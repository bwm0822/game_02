// 場景分頁的 prefab（docs/prefab.md 第 3 步）：prefab 庫、新增／刪除（prefab.json＋scenes.json 一筆 undo）、實例放置／拖放／拖曳／狀態、sandbox 建成遊戲物件、左欄摺疊
import {run} from './harness.mjs'

run('prefab-tool', async t => {
    await t.page.goto(new URL('/tools/#scene', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__sc);
    const r = await t.page.evaluate(async () => {
        const T = window.__tools, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f, n = 500) => {for (let i = 0; i < n && !await f(); i++) await sleep(20); return f();};
        const win = T.S.frames.scene.contentWindow, sc = win.__sc, doc = win.document;
        const game = () => doc.getElementById('game').contentWindow;
        const sb = () => game().__sb;
        const Phaser_intersect = (a, b) => {
            const l = Math.max(a.x, b.x), t = Math.max(a.y, b.y), r = Math.min(a.right, b.right), bt = Math.min(a.bottom, b.bottom);
            return l < r && t < bt ? {x: (l + r) / 2, y: (t + bt) / 2} : null;
        };

        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        await write(json, 'item.json', JSON.stringify({wood: {cat: 'CAT_ITEM'}, axe: {cat_sub: ['axe']}, hammer: {cat_sub: 'hammer'}}));
        await write(json, 'usage.json', await (await fetch('/assets/json/usage.json')).text());
        await write(json, 'role.json', await (await fetch('/assets/json/role.json')).text());
        // sandbox 的 DB 讀的是真的 particle.json：用遊戲裡有的 id（fire-charge 的 emitZone 是圓 (0,-16) r18）
        await write(json, 'particle.json', JSON.stringify({'fire-charge': {img: 'p-dot', mode: 'stream', emitZone: {type: 'edge', source: {x: 0, y: -16, r: 18}, quantity: 12}}}));
        const read = async (d, name) => {await sc.flush(); const fh = await d.getFileHandle(name).catch(() => null); return fh ? JSON.parse(await (await fh.getFile()).text()) : null;};
        const pfDisk = () => read(json, 'prefab.json');
        const scDisk = async () => (await read(await dir(proj, 'tools'), 'scenes.json'))?.['測試'];

        await until(() => sc.S.ready && sb()?.map);
        await T.setProject(proj);
        await until(() => sc.S.root);
        await sc.flush();
        await until(() => sc.S.ready && sb()?._send);
        sb()._send({sb: 'ctx', tx: 1, ty: 1, wx: 48, wy: 64, key: null, cx: 30, cy: 30});
        await until(() => doc.querySelector('.addpanel'));
        doc.querySelector('.addpanel [data-tab="prefab"]').click();
        out.emptyLib = doc.querySelector('.addpanel .plist').textContent;
        sc.panel.close();

        await sc.addScene('測試');
        // 新增空白 prefab：寫 prefab.json、場景中間放一個實例、選起來
        await sc.newPrefab('forge');
        out.newPf = [await pfDisk(), (await scDisk()).prefabs, sc.S.pick, doc.querySelector('#right .sec')?.firstChild.textContent];
        await sc.newPrefab('bad id');
        out.badId = doc.getElementById('status').textContent;
        await sc.undo();
        out.undoNew = [await pfDisk(), (await scDisk()).prefabs ?? null];
        await sc.redo();
        out.redoNew = [Object.keys(await pfDisk()), (await scDisk()).prefabs?.length];

        // 別的分頁改了 prefab.json（廣播）：分頁重讀、sandbox 照新內容重建
        const def = {look: 'off', acts: {turn_on: 'on'}, thumb: {x: -16, y: -32, w: 32, h: 32},
                     parts: [{img: 'Barrel'}, {img: 'Crate', y: -24, look: 'on'}, {light: {r: 80}, look: 'on'}]};
        await write(json, 'prefab.json', JSON.stringify({forge: def}, null, 2) + '\n');
        new BroadcastChannel('tools').postMessage({type: 'saved', file: 'prefab.json'});
        await until(() => sc.S.prefabs.forge?.parts);
        const inst = () => sb()._insts?.f1;
        out.built = await until(() => inst()?.go?.view?._parts?.length === 3) && [inst().go.constructor.name, inst().go.bb.prefab, inst().go.getLook(),
            inst().go.view._shape.list.map(c => c.visible)];
        // 放置面板（空地右鍵）的 prefab 分頁：列出、可拖、右鍵管理
        const openPanel = async (tab = 'prefab') => {
            await until(() => sc.S.ready && sb()?._send);
            sb()._send({sb: 'ctx', tx: 1, ty: 1, wx: 48, wy: 64, key: null, cx: 30, cy: 30});
            await until(() => doc.querySelector('.addpanel'));
            doc.querySelector(`.addpanel [data-tab="${tab}"]`).click();
        };
        await openPanel();
        out.libRow = [...doc.querySelectorAll('.addpanel .prow')].map(e => [e.dataset.prefab, e.draggable]);
        doc.querySelector('.addpanel .prow[data-prefab="forge"]').dispatchEvent(new win.MouseEvent('contextmenu', {bubbles: true, clientX: 60, clientY: 60}));
        out.libMenu = [...doc.querySelectorAll('.ctxmenu button')].map(b => b.textContent);
        doc.querySelector('.ctxmenu')?.remove();
        out.libHead = [...doc.querySelectorAll('.addpanel .phead button')].map(b => b.textContent);
        sc.panel.close();

        // 點選：sandbox 點得到、右欄
        const g = inst().go;
        out.pick = sb()._pickAt(g.x, g.y - 3)?.key;
        // 點選框＝目前看得見的 png（off：只有 Barrel 17×22，origin 底部中間）
        const bx = sb()._instBox(inst());
        out.box = [bx.x - g.x, bx.y - g.y, bx.width, bx.height];
        out.pickThumb = [sb()._pickAt(g.x + 7, g.y - 20)?.key ?? null, sb()._pickAt(g.x, g.y - 24)?.key ?? null];
        doc.getElementById('chkAnchor').click();
        out.pickOff = await until(() => sb()._anchorOn === false) && [sb()._instAt(g.x, g.y), sb()._pickAt(g.x + 7, g.y - 20)?.key ?? null, sb()._anchorPt()];
        doc.getElementById('chkAnchor').click();
        await until(() => sb()._anchorOn === true);
        // hover 虛框：事件外 activePointer.worldX 是螢幕座標，要照鏡頭換算；鏡頭縮放／捲動後，螢幕座標剛好落在框裡的框外點不能亮
        {
            const cam = sb().cameras.main, z0 = cam.zoom, sx0 = cam.scrollX, sy0 = cam.scrollY;
            const ptr = sb().input.activePointer, mgr = sb().input.manager, over0 = mgr.isOver;
            cam.setZoom(2).centerOn(g.x + 200, g.y + 150);
            await sleep(100);
            const lit = (wx, wy) => {
                const sx = (wx - cam.worldView.x)*cam.zoom, sy = (wy - cam.worldView.y)*cam.zoom;
                ptr.x = sx; ptr.y = sy; ptr.worldX = sx; ptr.worldY = sy; mgr.isOver = true;
                const gg = {n: 0, lineStyle() {return this;}, lineBetween() {this.n++; return this;}};
                sb()._drawInstHover(gg, cam.zoom);
                return gg.n > 0;
            };
            const ib = sb()._instBox(inst());
            const trap = {x: g.x / cam.zoom + cam.worldView.x, y: (g.y - 10) / cam.zoom + cam.worldView.y};
            const trapScr = {x: (trap.x - cam.worldView.x)*cam.zoom, y: (trap.y - cam.worldView.y)*cam.zoom};
            out.hoverCam = [lit(g.x, g.y - 10), ib.contains(trap.x, trap.y), ib.contains(trapScr.x, trapScr.y) && lit(trap.x, trap.y)];
            sb()._drag = {anchor: true, inst: inst(), key: 'f1', dx: 0, dy: 0, cur: {x: g.x, y: g.y}};
            out.hoverAnchor = lit(g.x, g.y - 10);
            sb()._drag = null;
            mgr.isOver = over0;
            cam.setZoom(z0).setScroll(sx0, sy0);
        }
        sc.pickRole('f1');
        await until(() => sb()._sel === 'f1');
        const fk = (x, y) => ({leftButtonDown: () => true, rightButtonDown: () => false, middleButtonDown: () => false, worldX: x, worldY: y, x, y, event: {shiftKey: false, clientX: 0, clientY: 0}});
        const x0 = g.x, y0 = g.y;
        sb().input.emit('pointerdown', fk(x0 + 2, y0 - 2));
        sb().input.emit('pointermove', fk(x0 + 7, y0 - 2));
        sb().input.emit('pointerup', fk(x0 + 7, y0 - 2));
        out.anchorDragInst = await until(async () => (await scDisk()).prefabs[0].x === x0 + 5) && [(await scDisk()).prefabs[0].x - x0, (await scDisk()).prefabs[0].y - y0];
        // 沒選中時從點選框按下去：一下選取＋拖
        sc.pickRole(null);
        await until(() => sb()._sel === null && inst()?.go?.active && inst().go.x === x0 + 5);
        const g2 = inst().go, x1 = g2.x, y1 = g2.y;
        sb().input.emit('pointerdown', fk(x1 + 7, y1 - 20));
        const selBox = sb()._sel;
        sb().input.emit('pointermove', fk(x1 + 10, y1 - 20));
        sb().input.emit('pointerup', fk(x1 + 10, y1 - 20));
        out.boxDragInst = await until(async () => (await scDisk()).prefabs[0].x === x1 + 3 && sc.S.pick === 'f1') && [selBox, (await scDisk()).prefabs[0].x - x1, sc.S.pick];
        // 角色疊在點選框上：角色優先
        const g3 = await until(() => inst()?.go?.active && inst().go.x === x1 + 3) && inst().go;
        const [rtx, rty] = sb().map.worldToTile(g3.x, g3.y);
        await sc.addRole('mary', rtx, rty);
        const role = await until(() => sb().roles.find(p => p.visible && p.getShapeRect));
        // 錨點（8 螢幕 px）照舊優先於角色，點框裡離錨點最遠的那一排
        const rr = role.getShapeRect(), ib = sb()._instBox(inst());
        const ir = Phaser_intersect(rr, ib) && {x: Phaser_intersect(rr, ib).x, y: Math.max(rr.y, ib.y) + 1};
        out.rolePrio = ir && [sb()._instBoxAt(ir.x, ir.y)?.[0] === 'f1' && !sb()._instAt(ir.x, ir.y) && sb()._pickAt(ir.x, ir.y)?.key === role.key];
        await sc.undo();
        await until(() => !sb().roles.some(p => p.visible));
        sc.pickRole('f1');
        out.right = doc.querySelector('#right .sec').textContent;
        out.lookOpts = [...doc.querySelectorAll('#right [data-k="instLook"] option')].map(o => o.value);

        // 狀態：寫進實例、sandbox 重建成 on（Crate 出現、光源一盞）
        await sc.setInst('f1', {look: 'on'});
        out.look = await until(() => inst()?.go?.getLook?.() === 'on') && [(await scDisk()).prefabs[0].look, inst().go.view._shape.list.map(c => c.visible),
            inst().go.view._parts.filter(e => e.light).length];

        // sandbox 拖曳放開（moveInst）→ 寫檔
        sb()._send({sb: 'moveInst', key: 'f1', x: 200, y: 160});
        out.move = await until(async () => (await scDisk()).prefabs[0].x === 200) && [(await scDisk()).prefabs[0], await until(() => inst()?.go?.x === 200) && [inst().go.x, inst().go.y]];

        // 方向鍵
        await sc.nudge(1, 0);
        out.nudge = (await scDisk()).prefabs[0].x;

        // 從 prefab 庫拖進畫面（HTML5 drop 事件）
        const cv = game().document.querySelector('canvas'), rect = cv.getBoundingClientRect();
        const dt = new (game().DataTransfer)();
        dt.setData('application/x-prefab', 'forge');
        cv.dispatchEvent(new (game().DragEvent)('drop', {dataTransfer: dt, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true}));
        out.drop = await until(async () => (await scDisk()).prefabs?.length === 2) && [(await scDisk()).prefabs[1].key, (await scDisk()).prefabs[1].prefab, sc.S.pick,
            await until(() => sb()._insts?.f2?.go?.active)];

        // 👁 藏＝sandbox 不建
        sc.toggleHide('f2');
        out.hide = await until(() => !sb()._insts.f2) && !sb()._insts.f2;
        sc.toggleHide('f2');
        out.unhide = await until(() => sb()._insts.f2?.go?.active);

        // 左欄：沒有 prefab 庫、物件一層（沒有可摺的段）
        out.fold = [!!doc.getElementById('lib'), doc.querySelectorAll('#left [data-fold]').length, [...doc.querySelectorAll('#tree .item')].map(e => e.dataset.key)];

        // 刪 prefab：連場景裡的實例一起拿掉；undo 一起回來
        await sc.deletePrefab('forge', true);
        out.delPf = [await pfDisk(), (await scDisk()).prefabs ?? null, await until(() => !sb()._insts.f1 && !sb()._insts.f2)];
        await sc.undo();
        out.undoDel = [Object.keys(await pfDisk()), (await scDisk()).prefabs?.length];

        // 刪實例（Del）
        sc.pickRole('f2');
        await sc.deleteObj('f2');
        out.delInst = (await scDisk()).prefabs.map(o => o.key);

        // ---------- 右欄改 prefab 內容：實例面板＋prefab 欄位＋零件清單 ----------
        await sc.setInst('f1', {x: 400, y: 288, look: undefined});
        sc.pickRole('f1');
        const partRows = () => [...doc.querySelectorAll('#right .part')].map(e => [+e.dataset.part, e.classList.contains('off')]);
        const secs = () => [...doc.querySelectorAll('#right .sec')].map(e => [...e.childNodes].find(n => n.nodeType === 3 && n.textContent.trim())?.textContent.trim());
        out.panel0 = [partRows(), secs()];
        // 右欄摺疊：屬性／零件／實例各自收起、記 localStorage；草稿列那條不摺
        const fold = (k) => doc.querySelector(`#right .head[data-fold="${k}"] .tw`)?.textContent;
        sc.toggleFold('right.props');
        sc.toggleFold('right.parts');
        out.rFold = [secs(), fold('right.props'), fold('right.parts'), doc.querySelectorAll('#right .part').length, !!doc.querySelector('#right [data-k="defAct"]'),
            JSON.parse(win.localStorage.getItem('tools.scene.fold'))];
        sc.toggleFold('right.inst');
        out.rFoldInst = [secs()[0], !!doc.querySelector('#right [data-k="instLook"]')];
        sc.toggleFold('right.inst');
        sc.toggleFold('right.props');
        // 零件摺著時開零件（sandbox 點到）＝自動打開、記住
        sc.openPart(1);
        out.rAutoOpen = [fold('right.parts'), doc.querySelectorAll('#right .partform').length, JSON.parse(win.localStorage.getItem('tools.scene.fold'))];
        sc.openPart(null);
        out.rStayOpen = fold('right.parts');
        // 點零件展開表單；改欄位＝草稿（記憶體＋sandbox 照草稿畫），prefab.json／scenes.json 都不動
        sc.openPart(0);
        out.open = [doc.querySelectorAll('#right .partform').length, !!doc.querySelector('#right .partform [data-k="x"]'), doc.querySelector('#right .partform')?.previousElementSibling?.dataset.part,
            /\bfalse\b/.test(doc.querySelector('#right').textContent), doc.querySelectorAll('#right .hint').length];
        const sc0 = JSON.stringify(await scDisk()), pf0 = JSON.stringify(await pfDisk());
        const draft = () => sc.S.draft?.pf;
        await sc.setPart('forge', 0, {x: 10});
        out.moveImg = [draft().parts[0], JSON.stringify(await pfDisk()) === pf0, JSON.stringify(await scDisk()) === sc0,
            !!doc.querySelector('#right .head[data-fold="right.inst"] [data-k="saveDraft"]'), await openPanel().then(() => doc.querySelector('.addpanel .prow[data-prefab="forge"] .lab')?.textContent)];
        sc.panel.close();
        out.sbDraft = await until(() => inst()?.go?.view?._shape?.list?.[0]?.x === 10);
        // 加光源：零件摺著時按標題列的＋光源＝放在錨點、沒有 look、自動打開並展開它；光源欄位寫進 light
        sc.toggleFold('right.parts');
        const addBtn = doc.querySelector('#right .head[data-fold="right.parts"] [data-k="addLight"]');
        out.addBtns = [...doc.querySelectorAll('#right .head[data-fold="right.parts"] button')].map(b => b.textContent);
        addBtn.click();
        await until(() => draft().parts.length === 4);
        out.addLight = [draft().parts.at(-1), sc.S.part, fold('right.parts'), doc.querySelectorAll('#right .partform').length];
        // 光源零件表單的「擾動」：勾＝寫進 light.flicker（草稿）、取消勾拿掉
        doc.querySelector('#right .partform [data-k="flicker"]').click();
        out.partFlicker = [draft().parts[3].light.flicker, await until(() => inst()?.go?.view?._parts?.find(e => e.light)?.light?.flicker?.hz === 8)];
        doc.querySelector('#right .partform [data-k="flicker"]').click();
        out.partFlicker.push(draft().parts[3].light.flicker ?? null);
        await sc.setPart('forge', 3, {r: 90, look: 'on'});
        out.setLight = draft().parts[3];
        doc.querySelector('#right .part[data-part="3"]').dispatchEvent(new win.MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
        [...doc.querySelectorAll('.ctxmenu button')].find(b => b.textContent === '複製').click();
        await until(() => sc.S.part === 4);
        const dupe = JSON.stringify(draft().parts[4]) === JSON.stringify(draft().parts[3]) && sc.pselOf().parts.join() === '4';
        await sc.undo();
        const undone = draft().parts.length === 4 && sc.S.part === 3;
        await sc.redo();
        out.partDuplicate = dupe && undone && draft().parts.length === 5 && sc.S.part === 4 && sc.pselOf().parts.join() === '4';
        await sc.undo();
        await sc.movePart('forge', 3, -1);
        out.movePart = [draft().parts.map(p => p.img ?? p.light?.r), sc.S.part];
        await sc.delPart('forge', 2);
        out.delPart = [draft().parts.length, sc.S.part];
        // prefab 欄位：預設狀態、acts、defAct、占地方塊
        await sc.setPf('forge', {acts: {turn_on: 'on', turn_off: 'off'}, api: {fire_on: 'on'}, defAct: 'turn_on', grid: {x: -16, y: -16, w: 32, h: 16}});
        out.panel = [[...doc.querySelectorAll('#right tr[data-act]')].map(e => e.dataset.act),
            doc.querySelector('#right [data-k="defAct"]').value, doc.querySelector('#right [data-k="grid.w"]').value];
        out.api = [...doc.querySelectorAll('#right tr[data-api]')].map(e => e.dataset.api);
        // 草稿中 undo＝退草稿裡的步驟
        await sc.undo();
        out.undoPf = [draft().acts ?? null, JSON.stringify(await pfDisk()) === pf0];
        await sc.redo();
        // 儲存：寫 prefab.json；全域 undo 一筆退回整份草稿
        await sc.saveDraft();
        const saved = (await pfDisk()).forge;
        out.save = [saved.parts.map(p => p.img ?? p.light?.r), saved.parts[0].x, saved.defAct, sc.S.draft, sc.S.pick];
        await sc.undo();
        out.saveUndo = JSON.stringify(await pfDisk()) === pf0;
        await sc.redo();
        // 光源零件的把手：選取才出（點光源＝圈的右邊一個）；拖＝右欄 r 即時＋黃框、放開寫草稿一筆；聚光燈多弧兩端、半徑把手連 dir
        sc.pickRole('f1');
        await sc.setInst('f1', {look: 'on'});
        const li = sc.S.prefabs.forge.parts.findIndex(p => p.light);
        const L = () => inst()?.go?.view?._parts?.find(e => e.i === li)?.light;
        await until(() => sb()._inspected() && L());
        const lhs = () => sb()._partLightHandles();
        out.lhNone = lhs().length;
        sc.togglePartSel(li);
        await until(() => lhs().length === 1);
        const h0 = lhs()[0], lx = L().x, ly = L().y, rIn = () => doc.querySelector('#right .partform [data-k="r"]');
        out.lhPos = [h0.kind, h0.x - lx, h0.y - ly];
        sb().input.emit('pointerdown', fk(h0.x, h0.y));
        sb().input.emit('pointermove', fk(lx + 100.4, ly + 3));
        out.lhLive = await until(() => rIn()?.value === '100') && [sc.S.part, rIn()?.value, rIn()?.classList.contains('live'), L().radius, sc.S.draft];
        sb().input.emit('pointerup', fk(lx + 100.4, ly + 3));
        out.lhDrop = await until(() => draft()?.parts[li].light.r === 100) && [draft().parts[li].light, rIn()?.classList.contains('live'), sc.S.draft.undo.length,
            JSON.stringify(await pfDisk()) === JSON.stringify(sc.S.prefabs)];
        await sc.setPart('forge', li, {arc: 90, dir: 0});
        await until(() => L()?.spot?.arc === 90 && lhs().length === 3);
        const c = {x: L().x, y: L().y};
        out.lhSpot = lhs().map(hd => [hd.kind, Math.round(hd.x - c.x), Math.round(hd.y - c.y)]);
        const un2 = sc.S.draft.undo.length, hr0 = lhs()[0];
        sb().input.emit('pointerdown', fk(hr0.x, hr0.y));
        sb().input.emit('pointermove', fk(c.x + 1, c.y + 50));
        sb().input.emit('pointerup', fk(c.x + 1, c.y + 50));
        await until(() => draft().parts[li].light.dir === 89 && L()?.spot?.dir === 89);
        const ha = lhs().find(hd => hd.kind === 'arc'), a30 = (89 + 30)*Math.PI/180;
        sb().input.emit('pointerdown', fk(ha.x, ha.y));
        sb().input.emit('pointermove', fk(c.x + 40*Math.cos(a30), c.y + 40*Math.sin(a30)));
        sb().input.emit('pointerup', fk(c.x + 40*Math.cos(a30), c.y + 40*Math.sin(a30)));
        out.lhSpotDrag = await until(() => draft().parts[li].light.arc === 60) && [draft().parts[li].light, sc.S.draft.undo.length - un2];
        sc.togglePartSel(li);
        await until(() => lhs().length === 0);
        sc.dropDraft();
        await until(() => !sc.S.draft && L()?.radius === 80 && !L().spot);
        await sc.undo();
        await until(() => inst()?.go?.getLook?.() === 'off');
        // 外部 png 零件：草稿中 sandbox 直接載原圖（pct 乘進 scale）；儲存時照 pct 烤進 textures/prefabs/forge/、改成 texture key、算縮圖外框
        await sc.addPart('forge', 'png', 'file:public/assets/textures/props/Crate.png');
        await sc.setPart('forge', 3, {pct: 50});
        const imgs = (o) => (o?.list ?? []).flatMap(c => (c.list ? imgs(c) : [c]));
        const fileImg = () => imgs(inst()?.go?.view?._shape).find(c => c.texture?.key?.startsWith('file|'));
        out.sbFile = await until(() => fileImg()?.scaleX === 0.5) && fileImg().texture.key;
        const crate = await new Promise(res => {const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = '/assets/textures/props/Crate.png';});
        await sc.saveDraft();
        const baked = await (await (await dir(proj, 'public', 'assets', 'textures', 'prefabs', 'forge')).getFileHandle('forge-Crate.png').catch(() => null))?.getFile();
        const pf = (await pfDisk()).forge;
        out.exit = [sc.S.pick, pf.parts.find(p => p.img === 'forge-Crate') ?? null, !!baked, pf.thumb, crate];
        // 有草稿時取消選取：問 儲存／放棄／取消
        const dlg = doc.getElementById('dlgAsk');
        const answer = async (v) => {await until(() => dlg.open); dlg.close(v); await sleep(50); await sc.flush();};
        const pf1 = JSON.stringify(await pfDisk());
        await sc.setPf('forge', {look: 'on'});
        sc.pickRole(null);
        await answer('cancel');
        out.leaveCancel = [sc.S.pick, !!sc.S.draft];
        sc.pickRole(null);
        await answer('drop');
        out.leaveDrop = [sc.S.pick, sc.S.draft, JSON.stringify(await pfDisk()) === pf1];
        sc.pickRole('f1');
        await sc.setPf('forge', {look: 'on'});
        sc.pickRole(null);
        await answer('save');
        await until(() => sc.S.pick === null);
        out.leaveSave = [sc.S.pick, (await pfDisk()).forge.look];
        // 別處改了草稿那筆：問 保留草稿／用新的
        sc.pickRole('f1');
        await sc.setPf('forge', {look: 'off'});
        await write(json, 'prefab.json', JSON.stringify({...await pfDisk(), forge: {...(await pfDisk()).forge, defAct: 'turn_off'}}, null, 2) + '\n');
        new BroadcastChannel('tools').postMessage({type: 'saved', file: 'prefab.json'});
        await answer('theirs');
        await until(() => !sc.S.draft);
        out.conflict = [sc.S.draft, sc.S.prefabs.forge.defAct, sc.S.prefabs.forge.look];
        // 面板點 prefab 一下：放在右鍵的位置、選起來、面板關
        sc.pickRole(null);
        await openPanel();
        const nInst = (await scDisk()).prefabs.length;
        doc.querySelector('.addpanel .prow[data-prefab="forge"]').click();
        out.libPick = await until(async () => (await scDisk()).prefabs.length === nInst + 1)
            && [(o => [o.prefab, o.x, o.y, o.key === sc.S.pick])((await scDisk()).prefabs.at(-1)), !doc.querySelector('.addpanel')];
        await sc.deleteObj(sc.S.pick);

        // ---------- 組成 prefab ----------
        await sc.addScene('組成');
        const cDisk = async () => (await read(await dir(proj, 'tools'), 'scenes.json'))['組成'];
        await sc.addProp('Barrel', 200, 200);
        await sc.addEmitter('campfire', 0, -30);
        await sc.setEmitter('e1', {follow: 'p1', def: {img: 'p-dot', speedY: -20}});
        await sc.addLight(210, 190);
        await sc.setLight('l1', {follow: 'p1', x: 10, y: -10});
        await sc.composePrefab(null, {keys: ['p1', 'e1'], id: 'brazier'});
        const partDisk = () => read(json, 'particle.json');
        out.compose = [(await pfDisk()).brazier, (await partDisk())?.['brazier-campfire'] ?? null, await cDisk(), sc.S.pick];
        await sc.undo();
        out.composeUndo = [(await pfDisk()).brazier ?? null, (await partDisk())?.['brazier-campfire'] ?? null, (await cDisk()).props?.length, (await cDisk()).prefabs ?? null];
        await sc.redo();
        out.composeRedo = !!(await pfDisk()).brazier?.thumb;

        // ---------- Tiled：縮圖 png、prefabs.tsj、template ----------
        const assets = await dir(proj, 'public', 'assets');
        const has = async (path, name) => !!(await (await dir(assets, ...path.split('/'))).getFileHandle(name).catch(() => null));
        const tsj = await read(await dir(assets, 'tilesets'), 'prefabs.tsj');
        const tplB = await read(await dir(assets, 'templates', 'prefabs'), 'brazier.tj');
        const thB = (await pfDisk()).brazier.thumb;
        out.tiled = [await has('textures/prefabs', 'prefab-forge.png'), await has('textures/prefabs', 'prefab-brazier.png'),
            tsj.name, tsj.tiles.map(t => [t.id, t.image]), tsj.tiles.find(t => t.image.endsWith('prefab-brazier.png')).imagewidth === thB.w,
            tplB.object.gid === tsj.tiles.find(t => t.image.endsWith('prefab-brazier.png')).id + 1, [tplB.object.width, tplB.object.height].join() === [thB.w, thB.h].join(),
            tplB.object.type, tplB.object.properties, tplB.tileset.source];

        // 地圖：一個物件用 template、一個物件自己寫 prefab 屬性
        await write(await dir(assets, 'maps'), 't.json', JSON.stringify({layers: [{type: 'objectgroup', name: 'o', objects: [
            {id: 1, template: '../templates/prefabs/brazier.tj', x: 0, y: 0},
            {id: 2, gid: 1, x: 32, y: 32, width: 32, height: 32, properties: [{name: 'prefab', type: 'string', value: 'brazier'}]}]}]}));
        // 改名：prefab.json key＋所有場景的實例＋地圖／template／縮圖／tsj；複製
        await sc.renamePrefab('brazier', 'fire_pit');
        out.rename = [Object.keys(await pfDisk()), (await cDisk()).prefabs.map(o => o.prefab)];
        const tmap = await read(await dir(assets, 'maps'), 't.json');
        const tsj2 = await read(await dir(assets, 'tilesets'), 'prefabs.tsj');
        out.renameTiled = [tmap.layers[0].objects[0].template, tmap.layers[0].objects[1].properties[0].value,
            await has('templates/prefabs', 'fire_pit.tj'), await has('templates/prefabs', 'brazier.tj'),
            (await read(await dir(assets, 'templates', 'prefabs'), 'fire_pit.tj')).object.properties.find(p => p.name === 'prefab').value,
            await has('textures/prefabs', 'prefab-fire_pit.png'), await has('textures/prefabs', 'prefab-brazier.png'),
            tsj2.tiles.map(t => [t.id, t.image]).filter(([, i]) => i.includes('fire') || i.includes('brazier'))];
        // 刪除：地圖在用就擋
        await sc.deletePrefab('fire_pit', true);
        out.delBlocked = [Object.keys(await pfDisk()).includes('fire_pit'), doc.getElementById('status').textContent];
        await sc.dupPrefab('fire_pit', 'fire_pit-copy');
        out.dup = [Object.keys(await pfDisk()), JSON.stringify((await pfDisk())['fire_pit-copy']) === JSON.stringify((await pfDisk()).fire_pit),
            await has('templates/prefabs', 'fire_pit-copy.tj'), await has('textures/prefabs', 'prefab-fire_pit-copy.png')];
        await sc.deletePrefab('fire_pit-copy', true);
        out.delCopy = [Object.keys(await pfDisk()).includes('fire_pit-copy'), await has('templates/prefabs', 'fire_pit-copy.tj'), await has('textures/prefabs', 'prefab-fire_pit-copy.png'),
            (await read(await dir(assets, 'tilesets'), 'prefabs.tsj')).tiles.some(t => t.image.includes('copy'))];
        // undo／redo 刪除：Tiled 三樣照 prefab.json 重產／清掉
        const copyTiled = async () => [Object.keys(await pfDisk()).includes('fire_pit-copy'), await has('templates/prefabs', 'fire_pit-copy.tj'), await has('textures/prefabs', 'prefab-fire_pit-copy.png'),
            (await read(await dir(assets, 'tilesets'), 'prefabs.tsj')).tiles.some(t => t.image.includes('copy'))];
        await sc.undo();
        await sc.flush();
        out.delUndoTiled = await copyTiled();
        await sc.redo();
        await sc.flush();
        out.delRedoTiled = await copyTiled();

        // item.json 的 bb.prefab：刪除擋、改名連動（undo 回去）
        const items0 = sc.S.refs.items, itemText0 = await (await (await json.getFileHandle('item.json')).getFile()).text();
        await sc.dupPrefab('fire_pit', 'ip');
        await write(json, 'item.json', JSON.stringify({lamp_x: {bb: {prefab: 'ip'}}}, null, 2));
        sc.S.refs.items = {lamp_x: {bb: {prefab: 'ip'}}};
        await sc.deletePrefab('ip', true);
        out.itemBlock = [Object.keys(await pfDisk()).includes('ip'), doc.getElementById('status').textContent.includes('lamp_x')];
        await sc.renamePrefab('ip', 'ip2');
        out.itemRename = [(await read(json, 'item.json')).lamp_x.bb.prefab, sc.S.refs.items.lamp_x?.bb?.prefab];
        await sc.undo();
        await sc.flush();
        out.itemRenameUndo = (await read(json, 'item.json')).lamp_x.bb.prefab;
        await write(json, 'item.json', itemText0);
        sc.S.refs.items = items0;
        await sc.deletePrefab('ip', true);

        // 零件圖：textures/prefabs/<id>/ 自己用的搬到 .tbd、別處（另一個 prefab）在用的留著；undo 搬回、redo 再搬
        const hasIn = async (d, n) => !!await d.getFileHandle(n).catch(() => null);
        const tdc = await dir(assets, 'textures', 'prefabs', 'dc');
        const dcPng = await (await fetch('/assets/textures/props/Barrel.png')).blob();
        await write(tdc, 'dc-a.png', dcPng);
        await write(tdc, 'dc-b.png', dcPng);
        const dcPf0 = await pfDisk();
        await write(json, 'prefab.json', JSON.stringify({...dcPf0, dc: {parts: [{img: 'dc-a'}, {img: 'dc-b'}]}, dc2: {parts: [{img: 'dc-b'}]}}, null, 2) + '\n');
        await sc.deletePrefab('dc', true);
        await sc.flush();
        const tbdDc = await dir(assets, 'textures', '.tbd', 'prefabs', 'dc');
        out.dcDel = [!('dc' in await pfDisk()), await hasIn(tdc, 'dc-a.png'), await hasIn(tbdDc, 'dc-a.png'), await hasIn(tdc, 'dc-b.png'), await hasIn(tbdDc, 'dc-b.png')];
        await sc.undo();
        await sc.flush();
        out.dcUndo = ['dc' in await pfDisk(), await hasIn(tdc, 'dc-a.png'), await hasIn(tbdDc, 'dc-a.png'), await has('templates/prefabs', 'dc.tj')];
        await sc.redo();
        await sc.flush();
        out.dcRedo = [!('dc' in await pfDisk()), await hasIn(tdc, 'dc-a.png'), await hasIn(tbdDc, 'dc-a.png'), await has('templates/prefabs', 'dc.tj')];
        await sc.deletePrefab('dc2', true);
        await sc.flush();

        // ---------- 縮圖規則：圖＝預設狀態的 png（沒寫 look＋look 等於 prefab 的 look）、範圍＝所有狀態的 png（含角度）、畫不出東西＝框 ----------
        const tb = (pf) => sc.thumbFor(pf);
        const barrel = await tb({parts: [{img: 'Barrel'}]});
        out.thumbRule = [barrel, await tb({look: 'on', parts: [{img: 'Barrel'}, {img: 'Barrel', y: -40, look: 'off'}]}),
            await tb({parts: [{img: 'Barrel', angle: 90}]}), await tb({parts: [{img: 'Barrel', off: true}, {light: {r: 10}}]})];
        const px = (cv, x, y) => [...cv.getContext('2d').getImageData(x, y, 1, 1).data].join();
        const otherLook = await sc.TL.renderThumb({look: 'on', parts: [{img: 'Barrel', look: 'off'}]}, barrel);
        const defLook = await sc.TL.renderThumb({look: 'on', parts: [{img: 'Barrel', look: 'on'}]}, barrel);
        const plain = await sc.TL.renderThumb({parts: [{img: 'Barrel'}]}, barrel);
        const mid = (cv) => px(cv, barrel.w >> 1, barrel.h >> 1);
        out.thumbDraw = [px(otherLook, 2, 2) === mid(otherLook), px(otherLook, 0, 0).split(',')[3] !== '0',
            mid(plain) !== mid(otherLook), mid(defLook) === mid(plain)];
        // 左欄圖示：沒草稿＝縮圖（不是第一個零件），有草稿＝即時合成的 canvas
        const fpKey = (await cDisk()).prefabs.find(o => o.prefab === 'fire_pit').key;
        const libIcon = () => doc.querySelector(`#tree .item[data-key="${fpKey}"]`);
        out.libIcon = [!!libIcon()?.querySelector('canvas')];
        sc.pickRole(fpKey);
        await sc.setPf('fire_pit', {look: 'on'});
        out.libIcon.push(await until(() => !!libIcon()?.querySelector('canvas')));
        sc.dropDraft();
        // 重產：零件改了（別處手改 prefab.json），範圍變了＋地圖 t.json 在用 → 狀態列提示偏移；一筆 undo
        const pfText = await (await (await json.getFileHandle('prefab.json')).getFile()).text();
        const all = await pfDisk(), th0 = all.fire_pit.thumb;
        all.fire_pit.parts.push({img: 'Barrel', y: -60, look: 'on'});
        await write(json, 'prefab.json', JSON.stringify(all, null, 2) + '\n');
        new BroadcastChannel('tools').postMessage({type: 'saved', file: 'prefab.json'});
        await until(() => sc.S.prefabs.fire_pit.parts.length === all.fire_pit.parts.length);
        const nu = sc.S.undo.length;
        await sc.regenThumbs(['fire_pit']);
        const th1 = (await pfDisk()).fire_pit.thumb;
        out.regen = [th1.h > th0.h, doc.getElementById('status').textContent, sc.S.undo.length - nu];
        await sc.undo();
        out.regenUndo = JSON.stringify((await pfDisk()).fire_pit.thumb) === JSON.stringify(th0);
        await write(json, 'prefab.json', pfText);
        new BroadcastChannel('tools').postMessage({type: 'saved', file: 'prefab.json'});
        await until(() => sc.S.prefabs.fire_pit.parts.length === all.fire_pit.parts.length - 1);
        await sc.flush();

        // ---------- 草稿中拖實例：直接寫畫面位置、草稿還在；儲存不動實例（錨點編輯已拿掉）----------
        // 組成寫了 particle.json（sandbox 不重開，load 帶整份）；等實例建好
        await until(() => sc.S.ready && sb()?._insts?.f1?.go);
        sc.pickRole('f1');
        await sc.setPf('fire_pit', {grid: {x: -26, y: -16, w: 32, h: 16}});
        await sc.setPart('fire_pit', 0, {x: -10});
        await sc.setPart('fire_pit', 1, {x: -10});
        out.noAnchorEdit = [doc.querySelector('#right [data-k="anchorDx"]'), doc.querySelector('#right select[data-k="anchor.mode"]'),
            [...doc.querySelectorAll('#right .sec')].some(e => e.textContent.includes('移動錨點')), 'dx' in sc.S.draft, typeof sc.moveAnchor];
        sb()._send({sb: 'moveInst', key: 'f1', x: 230, y: 200});
        out.draftDrag = await until(async () => (await cDisk()).prefabs[0].x === 230) && [!!sc.S.draft, await until(() => sb()._insts.f1?.go?.x === 230),
            doc.querySelector('#right [data-k="x"]')?.value];
        await sc.saveDraft();
        const fp = (await pfDisk()).fire_pit;
        out.draftSave = [fp.parts.map(p => [p.x ?? 0, p.y ?? 0]), fp.grid.x, (await cDisk()).prefabs[0].x, sc.S.draft,
            await until(() => sb()._insts.f1?.go?.x === 230)];

        // ---------- 畫面互動：選中實例畫記號、點零件展開、拖零件、鍵盤 ----------
        sc.pickRole('f1');
        const ins = () => sb()._inspected?.();
        await until(() => ins());
        let go = ins().go;
        const holder0 = () => ins().go.view._parts.find(e => e.i === 0)?.holder;
        // 右鍵展開不選取；左鍵選取（切換、可多選）＝sandbox partSel、藍底；取消選取實例再選回來＝清掉
        const psNow = () => JSON.stringify(sb()._inspect?.partSel);
        const rclick = (el) => el.dispatchEvent(new win.MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
        const prow = (i) => doc.querySelector(`#right .part[data-part="${i}"]`);
        sc.openPart(null);
        await until(() => psNow() === '[]');
        rclick(prow(1));
        [...doc.querySelectorAll('.ctxmenu button')].find(b => b.textContent === '展開表單')?.click();
        out.openNoSel = [await until(() => sb()._inspect?.part === 1) && psNow(), sc.S.part, doc.querySelectorAll('#right select.mode').length];
        rclick(prow(1));
        [...doc.querySelectorAll('.ctxmenu button')].find(b => b.textContent === '收起表單')?.click();
        out.openToggle = await until(() => sc.S.part === null) && sc.S.part;
        prow(0).click();
        prow(1).click();
        out.rSel = [await until(() => psNow() === '[0,1]') && psNow(), doc.querySelectorAll('#right .part.picked').length,
            win.getComputedStyle(prow(0)).backgroundColor, sc.S.part];
        prow(0).click();
        out.rUnsel = await until(() => psNow() === '[1]') && psNow();
        // 點勾選框不算選取（點的是沒選的零件 0）
        prow(0).querySelector('input[type=checkbox]').click();
        await until(() => sc.S.draft?.pf.parts[0].off === true);
        out.chkNoSel = psNow();
        sc.dropDraft();
        await until(() => !sc.S.draft && prow(0) && !prow(0).classList.contains('off'));
        sc.pickRole(null);
        await until(() => !sb()._inspected());
        sc.pickRole('f1');
        out.selDeselect = await until(() => ins() && psNow() === '[]') && [psNow(), sc.S.part];

        // 選中實例的黃點：拖＝拖實例（立刻寫 scenes.json、不開草稿）；方向鍵＝移實例；再搬回原位
        const amFk = (x, y, shift = false) => ({leftButtonDown: () => true, rightButtonDown: () => false, middleButtonDown: () => false, worldX: x, worldY: y, x, y, event: {shiftKey: shift, clientX: 0, clientY: 0}});
        const gx = ins().go.x, gy = ins().go.y;
        sb().input.emit('pointerdown', amFk(gx, gy));
        sb().input.emit('pointermove', amFk(gx + 5.3, gy - 3));
        sb().input.emit('pointerup', amFk(gx + 5.3, gy - 3));
        out.selAnchorDrag = await until(async () => (await cDisk()).prefabs[0].x === gx + 5) && [(await cDisk()).prefabs[0].x - gx, (await cDisk()).prefabs[0].y - gy, sc.S.draft, sc.S.pick];
        const kd = (k, shift = false) => {doc.body.dispatchEvent(new win.KeyboardEvent('keydown', {key: k, shiftKey: shift, bubbles: true})); return sc.flush();};
        await kd('ArrowRight');
        out.selAnchorKey = await until(async () => (await cDisk()).prefabs[0].x === gx + 6) && [(await cDisk()).prefabs[0].x - gx, sc.S.draft];
        sb()._send({sb: 'moveInst', key: 'f1', x: gx, y: gy});
        await until(async () => (await cDisk()).prefabs[0].x === gx && sb()._insts.f1?.go?.x === gx);
        await until(() => ins());
        go = ins().go;
        out.partShow = [sb()._inspect.partSel, sb()._partAt(ins(), go.x - 10, go.y - 5), holder0().visible];
        // 零件勾選＝作用：沒勾寫 off（草稿）、sandbox 不建、取消選取、選不起來
        sc.togglePartSel(0);
        await until(() => psNow() === '[0]');
        doc.querySelector('#right [data-k="part0.on"]').click();
        out.partOff = await until(() => sc.S.draft?.pf.parts[0].off === true && ins() && !holder0()) && [sc.S.draft.pf.parts[0].off, !!holder0(), psNow(),
            (sc.togglePartSel(0), JSON.stringify(sc.pselOf().parts)), prow(0).classList.contains('off'), (await pfDisk()).fire_pit.parts[0].off ?? null];
        // png 停用＝點選框退回粒子點（外擴 16、最少 32×32）
        const pg = sb()._partGeom(ins(), 1), nb = sb()._instBox(ins());
        out.boxNoPng = [nb.width, nb.height, nb.centerX - pg.x, nb.centerY - pg.y];
        doc.querySelector('#right [data-k="part0.on"]').click();
        await until(() => !('off' in sc.S.draft.pf.parts[0]) && holder0());
        go = ins().go;
        sc.togglePartSel(0);
        sc.togglePartSel(1);
        await until(() => psNow() === '[0,1]');
        out.partAt = [holder0().visible, sb()._partAt(ins(), go.x - 10, go.y - 5), sb()._partAt(ins(), go.x - 10, go.y - 30), sb()._partAt(ins(), go.x + 500, go.y)];
        // 選取的兩個一起：方向鍵（連按併一步 undo）
        const key = (k) => {doc.body.dispatchEvent(new win.KeyboardEvent('keydown', {key: k, bubbles: true})); return sc.flush();};
        const xs = () => sc.S.draft.pf.parts.map(p => p.x ?? 0), mx0 = xs(), un0 = sc.S.draft.undo.length;
        await key('ArrowLeft');
        await key('ArrowLeft');
        out.multiNudge = [xs().map((x, i) => x - mx0[i]), sc.S.draft.undo.length - un0, (await cDisk()).prefabs[0].x === gx];
        await sc.undo();
        out.multiNudge.push(JSON.stringify(xs()) === JSON.stringify(mx0));
        // sandbox 拖其中一個：選取的一起動、放開一筆
        const fk0 = (x, y) => ({leftButtonDown: () => true, rightButtonDown: () => false, middleButtonDown: () => false, worldX: x, worldY: y, x, y, event: {shiftKey: false, clientX: 0, clientY: 0}});
        const un1 = sc.S.draft.undo.length;
        await until(() => (game().__dbg.DB._prefabDB.fire_pit.parts[0].x ?? 0) === mx0[0]);
        sb().input.emit('pointerdown', fk0(go.x - 14, go.y - 15));
        sb().input.emit('pointermove', fk0(go.x - 11, go.y - 15));
        sb().input.emit('pointerup', fk0(go.x - 11, go.y - 15));
        out.multiDrag = await until(() => xs()[0] === mx0[0] + 3) && [xs().map((x, i) => x - mx0[i]), sc.S.draft.undo.length - un1];
        await sc.undo();
        sc.togglePartSel(0);
        sc.togglePartSel(1);
        await until(() => psNow() === '[]');
        sb()._send({sb: 'part', key: 'f1', i: 0});
        out.inspect = await until(() => sb()._inspect?.part === 0) && [sc.S.part, sb()._inspect.boxes.grid, !!sb()._partGeom(ins(), 0).rect];
        sb()._send({sb: 'moveParts', key: 'f1', moves: [{i: 0, x: -6, y: 2}]});
        await until(() => sc.S.draft?.pf.parts[0].x === -6);
        sc.togglePartSel(0);
        await until(() => psNow() === '[0]');
        await key('ArrowRight');
        out.dragPart = [sc.S.draft.pf.parts[0], (await pfDisk()).fire_pit.parts[0]];
        sc.togglePartSel(0);
        await until(() => psNow() === '[]');

        // 方塊：左鍵選取（可多選）才畫、出 4 邊把手；沒勾的點了沒反應；拖右邊寫草稿、左邊拉不過對邊；零件選取才拖得動
        const brow = (k) => doc.querySelector(`#right tr[data-box="${k}"]`);
        const bsNow = () => JSON.stringify(sb()._inspect?.boxSel);
        out.modeBtn = doc.querySelectorAll('#right select.mode').length;
        brow('grid').click();
        brow('zone').click();
        await until(() => bsNow() === '["grid"]');
        const hds = sb()._boxHandles();
        out.boxHandles = [hds.map(hd => hd.k + hd.side), bsNow(), brow('grid').classList.contains('picked'), win.localStorage.getItem('tools.scene.boxMode')];
        // 方塊列右鍵沒反應、點數字欄不算選取
        rclick(brow('grid'));
        brow('grid').querySelector('[data-k="grid.x"]').click();
        await sleep(100);
        out.boxNoToggle = bsNow();
        const hr = hds.find(hd => hd.side === 'r');
        out.boxHit = sb()._boxHandleAt(hr.x + 1, hr.y - 1)?.side;
        const b0 = sb()._inspect.boxes.grid;
        sb()._drag = {box: 'grid', side: 'r', inst: ins(), key: 'f1', b0, cur: {...b0}};
        sb()._boxTo(sb()._drag, hr.x + 10.4, hr.y, false);
        sb()._endDrag();
        await until(() => sc.S.draft?.pf.grid.w === b0.w + 10);
        const bl = {box: 'grid', side: 'l', inst: ins(), key: 'f1', b0: sc.S.draft.pf.grid, cur: null};
        sb()._boxTo(bl, ins().go.x + 999, 0, false);
        out.boxDrag = [sc.S.draft.pf.grid, bl.cur, (await pfDisk()).fire_pit.grid];
        await sc.undo();
        out.boxUndo = sc.S.draft.pf.grid.w;
        sc.openPart(null);
        await until(() => sb()._inspect?.part === null);
        out.editPart = [sb()._partAt(ins(), go.x - 10, go.y - 5), (sc.togglePartSel(0), await until(() => psNow() === '[0]')) && sb()._partAt(ins(), go.x - 10, go.y - 5)];

        const fake = (x, y) => ({leftButtonDown: () => true, rightButtonDown: () => false, middleButtonDown: () => false, worldX: x, worldY: y, x, y, event: {shiftKey: false, clientX: 0, clientY: 0}});
        // 點選順序：edit 粒子／光源點＞錨點＞edit png 圖框
        const downAt = (x, y) => {sb().input.emit('pointerdown', fake(x, y)); const d = sb()._drag; sb()._drag = null; return d?.box ? 'box' : d?.p ? `part${d.part}` : d?.inst ? 'inst' : null;};
        brow('grid').click();
        await until(() => bsNow() === '[]');
        const ag = ins().go;
        out.prio = [sb()._partGeom(ins(), 0).rect.contains(ag.x, ag.y), downAt(ag.x, ag.y)];
        sc.togglePartSel(1);
        sb()._send({sb: 'moveParts', key: 'f1', moves: [{i: 1, x: 0, y: 0}]});
        await until(() => sc.S.draft?.pf.parts[1].x === undefined && psNow() === '[0,1]' && sb()._partGeom(ins(), 1)?.y === ins().go.y);
        out.prio.push(downAt(ins().go.x, ins().go.y));
        sc.togglePartSel(1);
        await until(() => psNow() === '[0]');
        out.prio.push(downAt(ins().go.x, ins().go.y));
        await sc.undo();
        await until(() => sc.S.draft?.pf.parts[1].x === -10);
        // ---------- 整筆 JSON：切換、不含 thumb、有錯留原文不套用、沒錯整筆換進草稿（thumb 保留）、undo、切回表單 ----------
        const jb = () => doc.querySelector('#right [data-k="pfJson"]');
        const jt = () => doc.querySelector('#right [data-k="pfJsonText"]');
        const jset = (v) => {const ta = jt(); ta.value = v; ta.dispatchEvent(new win.Event('input')); ta.dispatchEvent(new win.Event('change'));};
        const lab0 = sc.S.draft.pf.lab, jth0 = JSON.stringify(sc.S.draft.pf.thumb), nu0 = sc.S.draft.undo.length;
        jb().click();
        await until(() => jt());
        const j0 = JSON.parse(jt().value);
        out.pfJson = [jb().textContent, 'thumb' in j0, !!doc.querySelector('#right .part'), JSON.stringify(j0.parts) === JSON.stringify(sc.S.draft.pf.parts)];
        jset('{ "lab": ');
        await until(() => sc.S.pfJsonBad);
        out.pfJsonBad = [sc.S.draft.undo.length === nu0, jt().value, !!doc.querySelector('#right .sechead .warn')];
        jset(JSON.stringify({...j0, lab: 'JSON改'}));
        await until(() => sc.S.draft?.pf.lab === 'JSON改');
        out.pfJsonApply = [JSON.stringify(sc.S.draft.pf.thumb) === jth0, sc.S.pfJsonBad, (await pfDisk()).fire_pit.lab === 'JSON改', JSON.parse(jt().value).lab];
        await sc.undo();
        await until(() => sc.S.draft?.pf.lab === lab0);
        out.pfJsonUndo = (JSON.parse(jt().value).lab ?? null) === (lab0 ?? null);
        jb().click();
        await until(() => !jt() && doc.querySelector('#right .part'));
        out.pfJsonOff = jb().textContent;
        // ---------- 互動點／weight：weight 欄寫草稿；＋點＝{0,0} 並選取、sandbox 畫；拖（Shift 吸格子中心）放開寫草稿；
        //  pts 在 grid 裡且 weight≥1000 標 ⚠、改 10 不標；✕ 拿掉＋選取跟著；Esc 清選取 ----------
        const wIn = () => doc.querySelector('#right [data-k="weight"]');
        const setW = async (v) => {wIn().value = v; wIn().dispatchEvent(new win.Event('change')); await until(() => (sc.S.draft?.pf.weight ?? '') === (v === '' ? '' : +v));};
        await setW('10');
        doc.querySelector('#right [data-k="addPt"]').click();
        await until(() => JSON.stringify(sb()._inspect?.ptSel) === '[0]');
        out.ptAdd = [sc.S.draft.pf.weight, sc.S.draft.pf.pts, sb()._ptsSel().length, doc.querySelector('#right tr[data-pt="0"]')?.classList.contains('picked')];
        const q0 = sb()._ptsSel()[0], gm = ins().go, mp = sb().map;
        const sfake = (x, y) => ({...fake(x, y), event: {shiftKey: true, clientX: 0, clientY: 0}});
        sb().input.emit('pointerdown', fake(q0.x, q0.y));
        out.ptGrab = sb()._drag?.pt;
        sb().input.emit('pointermove', sfake(q0.x + 37, q0.y + 3));
        sb().input.emit('pointerup', sfake(q0.x + 37, q0.y + 3));
        const tc = mp.tileToWorld(...mp.worldToTile(q0.x + 37, q0.y + 3));
        const want = {x: Math.round(tc.x - gm.x), y: Math.round(tc.y - gm.y)};
        out.ptDrag = [await until(() => JSON.stringify(sc.S.draft.pf.pts[0]) === JSON.stringify(want)), sb()._drag, (await pfDisk()).fire_pit.pts ?? null];
        const gb = sc.S.draft.pf.grid;
        await sc.setPt('fire_pit', 0, {x: gb.x + 1, y: gb.y + 1});
        out.ptWarn = [!!wIn().parentElement.querySelector('.warn')];
        await setW('');
        out.ptWarn.push(!!wIn().parentElement.querySelector('.warn'), !!doc.querySelector('#right .sechead .warn'));
        // 下限 −1（牆）：−5 夾成 −1、−1 也標 ⚠
        wIn().value = '-5';
        wIn().dispatchEvent(new win.Event('change'));
        await until(() => sc.S.draft?.pf.weight === -1);
        out.wNeg = [sc.S.draft.pf.weight, wIn().min, !!wIn().parentElement.querySelector('.warn')];
        doc.querySelector('#right [data-k="addPt"]').click();
        await until(() => JSON.stringify(sb()._inspect?.ptSel) === '[0,1]');
        doc.querySelector('#right tr[data-pt="0"] button').click();
        await until(() => sc.S.draft.pf.pts?.length === 1);
        out.ptDel = [sc.S.draft.pf.pts, await until(() => JSON.stringify(sb()._inspect?.ptSel) === '[0]')];
        await key('Escape');
        out.ptEsc = await until(() => JSON.stringify(sb()._inspect?.ptSel) === '[]');
        await sc.setPf('fire_pit', {pts: undefined, weight: undefined});
        sc.togglePartSel(0);
        await until(() => psNow() === '[0]');
        // ---------- 粒子零件：[新增]＝問新 id＋範本進草稿副本、換 id、edit 時拖 zone＝改那個 id 的草稿副本、另存新 id、儲存寫 particle.json ----------
        const nP = sc.S.draft.pf.parts.length, np = () => sc.S.draft.pf.parts[nP];
        const psel = () => doc.querySelector('#right .partform select[data-k="particle"]');
        const sbP = (pid) => game().__dbg?.DB?._particleDB?.[pid];
        await sc.addPart('fire_pit', 'particle', '[新增]', 'fire-charge');
        out.dupPid = [sc.S.draft.pf.parts.length - nP, doc.getElementById('status').textContent.includes('已經有粒子')];
        await sc.addPart('fire_pit', 'particle', '[新增]', 'fire_pit-smoke');
        out.newPid = [np()?.particle, 'def' in np(), sc.S.part === nP, psel()?.value, !!sc.S.draft.ps['fire_pit-smoke']?.img,
            doc.querySelector('#right .partform [data-k="defState"]')?.textContent.includes('新的'), !!doc.querySelector('#right .partform .pform'),
            (await partDisk())['fire_pit-smoke'] ?? null, await until(() => !!sbP('fire_pit-smoke'))];
        // 展開零件自動捲右欄：表單比視窗高＝那一列貼頂；重畫（改選取）不再捲；放得下的表單＝捲到剛好看到底
        const rb = doc.getElementById('right'), rTop = () => rb.getBoundingClientRect().top + rb.clientTop;
        const rowOf = (i) => doc.querySelector(`#right .part[data-part="${i}"]`);
        sc.openPart(null);
        rb.style.height = '300px';
        rb.scrollTop = 0;
        sc.openPart(nP);
        out.scrollTall = [rb.scrollTop > 0, Math.abs(rowOf(nP).getBoundingClientRect().top - rTop()) <= 2];
        rb.scrollTop = 0;
        sc.togglePartSel(0);
        sc.togglePartSel(0);
        out.scrollStay = rb.scrollTop;
        sc.openPart(null);
        rb.style.height = '700px';
        rb.scrollTop = 0;
        const lastLight = sc.S.draft.pf.parts.findIndex(p => p.light);
        sc.openPart(lastLight >= 0 ? lastLight : 0);
        const fb = rowOf(sc.S.part).nextElementSibling.getBoundingClientRect().bottom, rbot = rTop() + rb.clientHeight;
        out.scrollFit = [fb <= rbot + 1, rowOf(sc.S.part).getBoundingClientRect().top >= rTop() - 1, rb.scrollTop > 0];
        rb.style.height = '';
        sc.openPart(nP);
        // 粒子內容可摺：標題（defState）跟 JSON 鈕留著、表單藏起來、記 tools.scene.fold
        const pHead = () => doc.querySelector('#right .partform .head[data-fold="right.partParticle"]');
        sc.toggleFold('right.partParticle');
        out.pFold = [pHead()?.querySelector('.tw')?.textContent, !!pHead()?.querySelector('[data-k="defState"]'), pHead()?.querySelector('button')?.textContent,
            !!doc.querySelector('#right .partform .pform'), JSON.parse(win.localStorage.getItem('tools.scene.fold')).includes('right.partParticle')];
        sc.toggleFold('right.partParticle');
        out.pFold.push(pHead()?.querySelector('.tw')?.textContent, !!doc.querySelector('#right .partform .pform'));
        psel().value = 'fire-charge';
        psel().dispatchEvent(new win.Event('change'));
        out.toLib = await until(() => np()?.particle === 'fire-charge') && [np(), psel().value, sc.particleUsers('fire-charge').length];
        sc.togglePartSel(nP);
        const pzw = () => sb()._partZoneOwners().find(w => w.i === nP);
        await until(() => pzw()?.zones.length === 1);
        const zc = pzw().c;
        sb().input.emit('pointerdown', fake(zc.x + 18, zc.y - 16));
        sb().input.emit('pointermove', fake(zc.x + 28, zc.y - 16));
        sb().input.emit('pointerup', fake(zc.x + 28, zc.y - 16));
        out.zoneDrag = await until(() => sc.S.draft.ps['fire-charge']?.emitZone?.source.x === 10) && [np(), sb()._pzsel?.i === nP, (await pfDisk()).fire_pit.parts.length,
            (await partDisk())['fire-charge'].emitZone.source.x, await until(() => sbP('fire-charge')?.emitZone?.source.x === 10)];
        // 另存新 id：草稿裡改過的內容一起帶過去、零件改用它；儲存只寫還有零件在用的（fire_pit-smoke 換掉了、fire-charge 也換掉了＝不寫）
        await sc.forkPartParticle('fire_pit', nP, 'fire_pit-charge');
        out.fork = [np(), sc.S.draft.ps['fire_pit-charge']?.emitZone?.source.x];
        await sc.saveDraft();
        const pd = await partDisk();
        out.savePs = [sc.S.draft, (await pfDisk()).fire_pit.parts[nP], pd['fire_pit-charge']?.emitZone?.source.x, pd['fire-charge'].emitZone.source.x, 'fire_pit-smoke' in pd];
        await sc.delPart('fire_pit', nP);
        await sc.saveDraft();
        // 別的分頁改了草稿碰過的粒子：一起問；保留＝留著草稿副本、儲存時蓋過去
        await sc.addPart('fire_pit', 'particle', 'fire-charge');
        const zq = {type: 'edge', source: {x: 5, y: -16, r: 18}, quantity: 12};
        sb()._send({sb: 'partZone', key: 'f1', i: nP, k: 'emitZone', z: zq});
        await until(() => sc.S.draft?.ps['fire-charge']?.emitZone.source.x === 5);
        const pd2 = await partDisk();
        await write(json, 'particle.json', JSON.stringify({...pd2, 'fire-charge': {...pd2['fire-charge'], quantity: 3}}, null, 2));
        new BroadcastChannel('tools').postMessage({type: 'saved', file: 'particle.json'});
        await until(() => dlg.open);
        const askText = dlg.textContent;
        await answer('keep');
        out.pConflict = [askText.includes('粒子 fire-charge'), sc.S.refs.particles['fire-charge'].quantity, sc.S.draft?.ps['fire-charge']?.emitZone.source.x];
        await sc.delPart('fire_pit', nP);
        await sc.saveDraft();

        // ---------- ✥ 編輯錨點：拖準星＝搬錨點（內容不動）、零件／方塊／pts 反向挪進草稿、實例畫在 存檔位置＋ad；方向鍵；undo；儲存補 scenes.json；Esc 關 ----------
        const aeBtn = () => doc.querySelector('#right [data-k="anchorEdit"]');
        const curDisk = async () => (await read(await dir(proj, 'tools'), 'scenes.json'))[sc.S.sel].prefabs.find(o => o.key === 'f1');
        const fp0 = structuredClone((await pfDisk()).fire_pit), i0 = await curDisk(), ag0 = {x: ins().go.x, y: ins().go.y};
        const dOf = (a, b, k) => (a?.[k] ?? 0) - (b?.[k] ?? 0);
        aeBtn().click();
        await until(() => sb()._inspect?.anchorEdit);
        out.aeOn = [aeBtn().classList.contains('on'), !!sb()._anchorEditAt(ag0.x, ag0.y)];
        sb().input.emit('pointerdown', fake(ag0.x, ag0.y));
        out.aeDrag = sb()._drag?.anchor === true;
        sb().input.emit('pointermove', fake(ag0.x + 5.4, ag0.y - 3));
        sb().input.emit('pointerup', fake(ag0.x + 5.4, ag0.y - 3));
        await until(() => sc.S.draft?.ad.x === 5 && ins()?.go.x === ag0.x + 5);
        const dp = sc.S.draft.pf;
        out.aeDraft = [sc.S.draft.ad, dp.parts.map((p, i) => [dOf(p, fp0.parts[i], 'x'), dOf(p, fp0.parts[i], 'y')]), dOf(dp.grid, fp0.grid, 'x'),
            (dp.pts ?? []).map((q, i) => dOf(q, fp0.pts[i], 'x')), ins().go.y - ag0.y, (await curDisk()).x === i0.x,
            [...doc.querySelectorAll('#right [data-k="x"]')].find(e => !e.closest('.partform'))?.value === String(i0.x + 5), !!doc.querySelector('#right [data-k="anchorAd"]')];
        await key('ArrowLeft');
        out.aeKey = sc.S.draft.ad.x;
        await sc.undo();
        out.aeUndo = sc.S.draft.ad.x;
        await sc.saveDraft();
        const f1 = await curDisk();
        out.aeSave = [sc.S.draft, f1.x - i0.x, f1.y - i0.y, (await pfDisk()).fire_pit.thumb.x - fp0.thumb.x, await until(() => ins()?.go.x === ag0.x + 5)];
        await sc.undo();
        out.aeSaveUndo = [(await curDisk()).x === i0.x, JSON.stringify((await pfDisk()).fire_pit) === JSON.stringify(fp0)];
        await key('Escape');
        await until(() => !sb()._inspect?.anchorEdit);
        out.aeOff = [sb()._inspect?.anchorEdit, aeBtn()?.classList.contains('on'), sc.S.pick];

        // ---------- hover 樣式：下拉寫草稿 hover:"fill"、sandbox 照草稿（遊戲的 hover＝ring＋填色 GM.HOVER_FILL）；外框＝沒寫；👁 預覽已拿掉 ----------
        const hvSel = () => doc.querySelector('#right [data-k="hover"]');
        const ring = () => sb()._insts.f1?.go.view._ring;
        hvSel().value = 'fill';
        hvSel().dispatchEvent(new win.Event('change'));
        await until(() => sc.S.draft?.pf.hover === 'fill' && game().__dbg.DB.prefab('fire_pit')?.hover === 'fill' && sb()._insts.f1?.go.view);
        sb()._insts.f1.go.view._setOutline(true);
        out.hvOn = await until(() => ring()) && [ring().layer.getPostPipeline('OutlineOnly').fill, game().__dbg.GM?.HOVER_FILL ?? 0.3, !!doc.querySelector('#right [data-k="hoverPreview"]')];
        sb()._insts.f1.go.view._setOutline(false);
        out.hvOff = await until(() => !ring());
        hvSel().value = '';
        hvSel().dispatchEvent(new win.Event('change'));
        out.hvNone = await until(() => sc.S.draft && !('hover' in sc.S.draft.pf)) && [!!hvSel(), (await pfDisk()).fire_pit.hover ?? null];

        // ---------- usage：下拉寫草稿（deco＝拿掉）、下面列 usage 的 prefab 參數、換 usage 清掉不屬於的參數、缺 full 零件 ⚠；sandbox 實例不掛元件 ----------
        const clsSel = () => doc.querySelector('#right [data-k="usage"]');
        const setCls = async (v, want) => {clsSel().value = v; clsSel().dispatchEvent(new win.Event('change')); await until(() => (sc.S.draft?.pf.usage ?? null) === want);};
        const fld = (k) => doc.querySelector(`#right [data-k="${k}"]`);
        out.clsOpts = [[...clsSel().options].map(o => o.value).includes('chop'), clsSel().value, !!fld('caps')];
        await setCls('chop', 'chop');
        out.chopParams = ['tool', 'hits.v', 'drop', 'drop.count', 'respawn.v'].map(k => !!fld(k));
        out.chopWarn = /full/.test(fld('usageWarn')?.title ?? '');
        out.kdChop = (() => {
            // 實例區（prefab／位置／狀態）不算；屬性區的方塊／動作／api 列另有自己的寫法
            const ks = [...doc.querySelectorAll('#right table.props td.k')].filter(td => !td.closest('tr[data-box]') && !td.closest('tr[data-act]') && !td.closest('tr[data-api]') &&
                !['prefab', '位置', '狀態'].includes(td.textContent));
            const t = (n) => ks.find(td => td.textContent === n)?.querySelector('.kd')?.title ?? '';
            const miss = ks.filter(td => !td.querySelector('.kd')?.title).map(td => td.textContent);
            return [ks.length > 0 && (miss.length ? miss.join('|') : true), /倒下/.test(t('respawn')), /cat_sub/.test(t('tool')), /class/.test(t('hover')) || /外框/.test(t('hover'))];
        })();
        out.toolOpts = [...fld('tool').options].map(o => o.value).join();
        fld('hits.v').value = '3';
        fld('hits.v').dispatchEvent(new win.Event('change'));
        await until(() => sc.S.draft?.pf.hits === 3);
        out.dropBtn = [fld('drop').tagName, fld('drop').textContent, !!fld('drop.clear')];
        fld('drop').click();
        await until(() => doc.querySelector('dialog.itempick[open] .tile[data-id="wood"]'));
        doc.querySelector('dialog.itempick .tile[data-id="wood"]').click();
        await until(() => sc.S.draft?.pf.drop?.id === 'wood');
        out.chopDrop = sc.S.draft.pf.drop;
        out.dropPicked = [!doc.querySelector('dialog.itempick[open]'), /wood/.test(fld('drop').textContent), !!fld('drop.clear')];
        fld('drop.clear').click();
        out.dropClear = await until(() => sc.S.draft && !sc.S.draft.pf.drop) && fld('drop').textContent;
        out.dropNoCur = await (async () => {
            fld('drop').click();
            await until(() => doc.querySelector('dialog.itempick[open] .tile[data-id="wood"]'));
            return !doc.querySelector('dialog.itempick .tile.cur');
        })();
        doc.querySelector('dialog.itempick .tile[data-id="wood"]').click();
        await until(() => sc.S.draft?.pf.drop?.id === 'wood');
        fld('drop').click();
        await until(() => doc.querySelector('dialog.itempick[open] .tile.cur'));
        out.dropCur = await (async () => {
            const box = doc.querySelector('dialog.itempick .tiles'), tile = box.querySelector('.tile.cur');
            const b = box.getBoundingClientRect(), r = tile.getBoundingClientRect();
            return [tile.dataset.id, doc.querySelectorAll('dialog.itempick .tile.cur').length, r.top >= b.top && r.bottom <= b.bottom,
                doc.querySelector('dialog.itempick .tabs button.on')?.dataset.tab === (sc.S.refs.items.wood?.cat ?? '#none')];
        })();
        doc.querySelector('dialog.itempick .tile[data-id="wood"]').click();
        await until(() => sc.S.draft?.pf.drop?.id === 'wood');
        await until(() => game().__dbg.DB.prefab('fire_pit')?.usage === 'chop' && sb()._insts.f1?.go.view);
        out.clsSb = [sb()._insts.f1.go.caps.length, Object.keys(sb()._insts.f1.go.coms).join(), (await pfDisk()).fire_pit.usage ?? null];
        // 左鍵動作下拉：沒設定／none／能力動作；換 usage 清掉不屬於的、none 留著
        const daSet = async (v) => {fld('defAct').value = v; fld('defAct').dispatchEvent(new win.Event('change')); await until(() => (sc.S.draft?.pf.defAct ?? '') === v);};
        const daBase = sc.S.draft.pf.defAct ?? '';
        await setCls('well', 'well');
        out.daWell = [[...fld('defAct').options].map(o => o.value).join(), /usage＝none/.test(fld('defAct').options[0].textContent)];
        await daSet('fill');
        out.daWell.push(sc.S.draft.pf.defAct);
        await setCls('chop', 'chop');
        out.daDrop = [sc.S.draft.pf.defAct ?? null, [...fld('defAct').options].map(o => o.value).join(), /usage＝/.test(fld('defAct').options[0].textContent)];
        await daSet('none');
        await setCls('bed', 'bed');
        out.daNone = sc.S.draft.pf.defAct;
        await sc.setPf('fire_pit', {defAct: 'nope'});
        out.daBad = [fld('defAct').value, !!fld('defActWarn')];
        await sc.setPf('fire_pit', {defAct: daBase || undefined});
        await setCls('harvest', 'harvest');
        out.clsSwitch = [sc.S.draft.pf.hits ?? null, sc.S.draft.pf.drop ?? null, !!fld('times.v'), !!fld('hits.v'), !!fld('yield')];
        await setCls('deco', null);
        out.clsNone = [!('usage' in sc.S.draft.pf), !fld('times.v')];

        // ---------- 被子：usage 有 bed 才有「被子」勾、只能一片（勾新的取消舊的）、🛏、被子在最底下 ⚠、換成沒 bed 的 usage 清掉 ----------
        {
            const parts0 = sc.S.draft.pf.parts, img = parts0.find(p => p.img)?.img;
            await sc.setPf('fire_pit', {parts: [{img}, {img}]});
            const blk = () => doc.querySelector('#right .partform [data-k="blanket"]');
            const flags = () => sc.S.draft.pf.parts.map(p => !!p.blanket).join();
            const marks = () => [0, 1].map(i => [!!fld(`part${i}.blanket`), !!doc.querySelector(`#right .part[data-part="${i}"] .warn`)]);
            sc.openPart(0);
            out.blDeco = !blk();
            await setCls('bed', 'bed');
            sc.openPart(1);
            blk().click();
            await until(() => flags() === 'false,true');
            out.bl1 = [flags(), JSON.stringify(marks())];
            sc.openPart(0);
            blk().click();
            await until(() => flags() === 'true,false');
            out.bl0 = [flags(), JSON.stringify(marks())];
            await setCls('deco', null);
            out.blClear = flags();
            await sc.setPf('fire_pit', {parts: parts0});
        }

        // ---------- hover 多邊形：「編輯外框…」對話框（底圖預設＝預設狀態的 png）畫 4 點閉合、Shift 吸世界格線交點；確定進草稿、sandbox 照草稿；
        //            搬錨點跟著反向挪；✕ 拿掉；取消不動 ----------
        {
            const hpDlg = () => doc.getElementById('dlgHoverPoly');
            const hpPtr = (x, y, o = {}) => hpDlg().querySelector('canvas').dispatchEvent(new win.PointerEvent('pointerdown', {bubbles: true, button: 0, ...hpDlg().__hp.toClient(x, y), ...o}));
            const raf2 = () => new Promise(res => win.requestAnimationFrame(() => win.requestAnimationFrame(res)));
            const pf0 = sc.S.draft.pf, i1 = sc.instOf('f1');
            doc.querySelector('#right [data-k="hoverPoly"]').click();
            await until(() => hpDlg()?.open && hpDlg().__hp);
            await raf2();
            const defImgs = (await import('/src/core/prefab.js')).defaultImgs(pf0);
            out.hpLayers = [hpDlg().__hp.layers.map(l => l.on), hpDlg().__hp.layers.map(l => defImgs.includes(pf0.parts[l.i]))];
            const step = +hpDlg().querySelector('[data-k=gridStep]').value;
            const near = (v, o) => Math.round((v + o) / step) * step - o;
            for (const [x, y] of [[-10.3, -20.2], [10.4, -20], [10, 0.3]]) hpPtr(x, y);
            hpPtr(3.3, 40.6, {shiftKey: true});
            hpPtr(-10.3, -20.2);
            await raf2();
            out.hpPts = [hpDlg().__hp.S.P.closed, hpDlg().__hp.S.P.pts.map(p => [p.x, p.y])];
            out.hpExp = [[-10, -20], [10, -20], [10, 0], [near(3.3, i1.x), near(40.6, i1.y)]];
            hpDlg().querySelector('[data-k=ok]').click();
            await until(() => sc.S.draft?.pf.hoverPoly && game().__dbg.DB.prefab('fire_pit')?.hoverPoly);
            out.hpDraft = [JSON.stringify(sc.S.draft.pf.hoverPoly) === JSON.stringify(out.hpExp), (await pfDisk()).fire_pit.hoverPoly ?? null,
                           doc.querySelector('#right [data-k="hoverPolyN"]')?.textContent.trim()];
            await sc.shiftAnchor('fire_pit', 2, 3);
            out.hpShift = JSON.stringify(sc.S.draft.pf.hoverPoly) === JSON.stringify(out.hpExp.map(([x, y]) => [x - 2, y - 3]));
            // 取消不動
            const p1 = sc.editHoverPoly('fire_pit');
            await until(() => hpDlg()?.open);
            const hpBtn = hpDlg().querySelector('[data-k=clear]'), hpWas = hpBtn.disabled;
            hpBtn.click();
            await raf2();
            out.hpClearBtn = [hpWas, hpDlg().__hp.S.P, hpBtn.disabled];
            hpDlg().querySelectorAll('.buttons button')[1].click();
            await p1;
            out.hpCancel = !!sc.S.draft.pf.hoverPoly;
            doc.querySelector('#right [data-k="hoverPolyClear"]').click();
            await until(() => !('hoverPoly' in sc.S.draft.pf));
            out.hpClear = !doc.querySelector('#right [data-k="hoverPolyN"]');
        }
        sc.dropDraft();

        brow('grid').click();
        await until(() => bsNow() === '["grid"]');

        // 拖曳中右欄數字跟著變＋黃框（屬性摺著自動打開）、草稿放開才寫
        const inp = (s) => doc.querySelector(`#right ${s}`);
        sc.toggleFold('right.props');
        out.propsFolded = !inp('[data-k="grid.h"]');
        const g0 = {...sb()._inspect.boxes.grid}, hb = sb()._boxHandles().find(hd => hd.side === 'b');
        sb()._drag = {box: 'grid', side: 'b', inst: ins(), key: 'f1', b0: g0, cur: {...g0}};
        sb().input.emit('pointermove', fake(hb.x, hb.y + 8));
        await until(() => inp('[data-k="grid.h"]')?.value === String(g0.h + 8));
        out.boxLive = [inp('[data-k="grid.h"]').value, inp('[data-k="grid.h"]').classList.contains('live'), inp('[data-k="grid.w"]').classList.contains('live'), (sc.S.draft?.pf ?? sc.S.prefabs.fire_pit).grid.h];
        sb().input.emit('pointerup', fake(hb.x, hb.y + 8));
        await until(() => sc.S.draft?.pf.grid.h === g0.h + 8);
        out.boxLiveEnd = [doc.querySelectorAll('#right input.live').length, sc.S.draft.pf.grid.h];
        brow('grid').click();
        await until(() => bsNow() === '[]');
        sc.openPart(null);
        const p0 = {...sc.S.draft.pf.parts[0]};
        sb().input.emit('pointerdown', fake(go.x - 10, go.y - 20));
        sb().input.emit('pointermove', fake(go.x - 3, go.y - 17));
        await until(() => inp('.partform [data-k="x"]')?.value === String(p0.x + 7));
        out.partLive = [sc.S.part, inp('.partform [data-k="x"]')?.value, inp('.partform [data-k="y"]')?.value, inp('.partform [data-k="y"]')?.classList.contains('live'), sc.S.draft.pf.parts[0].x];
        sb().input.emit('pointerup', fake(go.x - 3, go.y - 17));
        await until(() => sc.S.draft.pf.parts[0].x === p0.x + 7);
        out.partLiveEnd = [doc.querySelectorAll('#right input.live').length, sc.S.draft.pf.parts[0].x, sc.S.draft.pf.parts[0].y];
        await key('Escape');
        out.esc1 = [sc.S.part, sc.S.pick];
        sc.openPart(0);
        await key('Delete');
        out.delKey = [sc.S.draft.pf.parts.length, sc.S.part, sc.S.pick];
        doc.querySelector('#right [data-k="part0.on"]').click();
        out.hideBefore = await until(() => ins() && !ins().go.view._parts.some(e => e.i === 0));
        key('Escape');
        await answer('drop');
        out.esc2 = [sc.S.pick, sc.S.draft, (await pfDisk()).fire_pit.parts.length, await until(() => !sb()._inspected())];
        out.unhide = await until(() => sb()._insts.f1?.go.view._parts?.length === 2 && sb()._insts.f1.go.view._parts.every(e => e.on));

        // ---------- 測試互動（只測 hover）：工具列勾＝有 zone 的實例可互動（遊戲 hover、不畫虛框），點擊照常編輯；取消勾重建、zone 拿掉 ----------
        try {
            const tpf = sc.instOf('f1').prefab;
            sc.pickRole('f1');
            await until(() => sc.S.pick === 'f1');
            await sc.setPf(tpf, {zone: {x: -16, y: -32, w: 32, h: 32}, acts: {turn_on: 'on', turn_off: 'off'}, defAct: 'turn_on', look: 'off'});
            await sc.saveDraft();
            await sc.setInst('f1', {look: undefined});
            await until(() => !sc.S.draft && game().__dbg.DB.prefab(tpf)?.zone && sb()._insts.f1?.go.active && sb()._insts.f1.go.getLook() === 'off');
            out.tmPre = [!!sb()._insts.f1.go.view._zone, !!doc.getElementById('chkTest')?.checked];
            doc.getElementById('chkTest').click();
            await until(() => sb()._test && sb()._insts.f1?.go.view?._zone);
            const tgo = () => sb()._insts.f1.go, zc0 = (() => {const g = tgo(), z = g.view.zoneBox; return [g.x + z.x + z.w / 2, g.y + z.y + z.h / 2];})(), zc = () => zc0;
            out.tmOn = [sc.S.pick, !!tgo().view._zone];
            {
                const cam = sb().cameras.main, ptr = sb().input.activePointer, mgr = sb().input.manager, over0 = mgr.isOver;
                const [wx, wy] = zc(), sx = (wx - cam.worldView.x) * cam.zoom, sy = (wy - cam.worldView.y) * cam.zoom;
                Object.assign(ptr, {x: sx, y: sy, worldX: sx, worldY: sy});
                mgr.isOver = true;
                const gg = {n: 0, lineStyle() {return this;}, lineBetween() {this.n++; return this;}};
                sb()._drawInstHover(gg, cam.zoom);
                out.tmNoDash = [gg.n, sb()._pickAt(wx, wy)?.key ?? null];
                mgr.isOver = over0;
            }
            tgo().view._zone.emit('pointerover');
            out.tmHover = !!(tgo().view._ring || tgo().view._outline);
            tgo().view._zone.emit('pointerout');
            // zone 裡左鍵照常編輯：選取＋拖，不做遊戲的左鍵動作
            sc.pickRole(null);
            await until(() => sc.S.pick === null);
            sb().input.emit('pointerdown', fake(...zc()));
            out.tmLeft = [sb()._sel, !!sb()._drag?.inst, tgo().getLook()];
            sb().input.emit('pointerup', fake(...zc()));
            await until(() => sc.S.pick === 'f1');
            // 關掉：重建、zone 拿掉
            doc.getElementById('chkTest').click();
            await until(() => !sb()._test && !sb()._insts.f1?.go.view?._zone);
            out.tmOff = [sb()._test, !!sb()._insts.f1?.go.view?._zone];
        } catch (e) {out.tmErr = e.message + JSON.stringify([sb()._test, sc.S.test, sc.instOf('f1')?.prefab, sb()._insts.f1?.go.bb.interactive, !!sb()._insts.f1?.go.view?._zone, sc.S.pick, sc.S.draft?.key ?? null]);}
        return out;
    });

    t.check('面板 prefab 分頁：沒有 prefab 時提示', r.emptyLib.includes('還沒有 prefab'), r.emptyLib);
    t.eq('新增空白 prefab：prefab.json 一筆、場景中間放 f1、選起來（右欄實例面板）', JSON.stringify(r.newPf), JSON.stringify([{forge: {}}, [{key: 'f1', prefab: 'forge', x: 400, y: 288}], 'f1', '實例 f1']));
    t.check('id 不合法擋下', r.badId.includes('英數字'), r.badId);
    t.eq('undo：prefab.json 跟 scenes.json 一起回去', JSON.stringify(r.undoNew), JSON.stringify([{}, null]));
    t.eq('redo：兩個檔一起回來', JSON.stringify(r.redoNew), JSON.stringify([['forge'], 1]));
    t.eq('別處改 prefab.json：sandbox 照新內容建成 Fixture、預設 off', JSON.stringify(r.built), JSON.stringify(['Fixture', 'forge', 'off', [true, false]]));
    t.eq('放置面板 prefab 分頁：列出、可拖', JSON.stringify(r.libRow), JSON.stringify([['forge', true]]));
    t.eq('面板 prefab 右鍵：改名／複製／重產縮圖／刪除', JSON.stringify(r.libMenu), JSON.stringify(['改名…', '複製…', '重產縮圖', '刪除']));
    t.eq('面板 prefab 分頁標題：＋／⟳', JSON.stringify(r.libHead), JSON.stringify(['＋', '⟳']));
    t.eq('sandbox 點錨點選得到實例', r.pick, 'f1');
    t.eq('點選框＝目前看得見的 png 外框（Barrel 17×22）', JSON.stringify(r.box), JSON.stringify([-8.5, -22, 17, 22]));
    t.eq('點選框裡錨點以外選得到、框外選不到', JSON.stringify(r.pickThumb), JSON.stringify(['f1', null]));
    t.eq('工具列錨點沒勾：錨點不畫、點不到，點選框照樣選得到', JSON.stringify(r.pickOff), JSON.stringify([null, 'f1', null]));
    t.eq('hover 虛框照鏡頭換算游標：框裡亮、螢幕座標落在框裡的框外點不亮', JSON.stringify(r.hoverCam), JSON.stringify([true, false, false]));
    t.eq('拖 ✥ 錨點時不畫 hover 虛框', JSON.stringify(r.hoverAnchor), 'false');
    t.eq('從錨點拖：移動實例、寫檔', JSON.stringify(r.anchorDragInst), JSON.stringify([5, 0]));
    t.eq('沒選中時從點選框按下：選起來＋拖、寫檔', JSON.stringify(r.boxDragInst), JSON.stringify(['f1', 3, 'f1']));
    t.eq('角色疊在點選框上：角色優先', JSON.stringify(r.rolePrio), JSON.stringify([true]));
    t.eq('右欄：實例面板', r.right, '實例 f1');
    t.eq('狀態下拉：預設＋零件／acts 的狀態', JSON.stringify(r.lookOpts), JSON.stringify(['', 'off', 'on']));
    t.eq('改狀態：寫檔、sandbox 重建成 on（Crate 出現、一盞光）', JSON.stringify(r.look), JSON.stringify(['on', [true, true], 1]));
    t.eq('sandbox 拖曳放開：寫檔、重建在新位置', JSON.stringify(r.move), JSON.stringify([{key: 'f1', prefab: 'forge', x: 200, y: 160, look: 'on'}, [200, 160]]));
    t.eq('方向鍵 1px', r.nudge, 201);
    t.check('從 prefab 庫拖進畫面：放 f2、選起來、sandbox 建好', r.drop && r.drop[0] === 'f2' && r.drop[1] === 'forge' && r.drop[2] === 'f2' && r.drop[3], JSON.stringify(r.drop));
    t.check('👁 藏：sandbox 不建', r.hide);
    t.check('取消藏：建回來', r.unhide);
    t.check('左欄：沒有 prefab 庫、沒有可摺的段、實例列在物件清單', r.fold && !r.fold[0] && r.fold[1] === 0 && r.fold[2].includes('f1') && r.fold[2].includes('f2'), JSON.stringify(r.fold));
    t.eq('刪 prefab：prefab.json 拿掉、實例一起刪、sandbox 清掉', JSON.stringify(r.delPf), JSON.stringify([{}, null, true]));
    t.eq('undo 刪除：兩個檔一起回來', JSON.stringify(r.undoDel), JSON.stringify([['forge'], 2]));
    t.eq('刪實例', JSON.stringify(r.delInst), JSON.stringify(['f1']));

    // 右欄改 prefab 內容
    t.eq('右欄：實例＋屬性＋零件清單（沒有 prefab 標題列；不屬實例目前狀態 off 的標灰）', JSON.stringify(r.panel0),
         JSON.stringify([[[0, false], [1, true], [2, true]], ['實例 f1', '屬性', '右鍵動作', 'api', '占地方塊', '互動點', '零件（3）']]));
    t.eq('摺屬性＋零件：只剩標題、▸、記 localStorage', JSON.stringify(r.rFold),
         JSON.stringify([['實例 f1', '屬性', '零件（3）'], '▸', '▸', 0, false, ['right.props', 'right.parts']]));
    t.eq('摺實例', JSON.stringify(r.rFoldInst), JSON.stringify(['實例 f1', false]));
    t.eq('零件摺著時開零件：自動打開、記住', JSON.stringify(r.rAutoOpen), JSON.stringify(['▾', 1, []]));
    t.eq('收起零件不自動摺回', r.rStayOpen, '▾');
    t.eq('點零件：展開它的表單（一次一個）；右欄沒有漏出 false、沒有橘色說明', JSON.stringify(r.open), JSON.stringify([1, true, '0', false, 0]));
    t.eq('改零件＝草稿：相對錨點、兩個檔都不動、右欄出現儲存、面板標 ●', JSON.stringify(r.moveImg), JSON.stringify([{img: 'Barrel', x: 10}, true, true, true, '●']));
    t.check('sandbox 照草稿重建', r.sbDraft);
    t.eq('零件標題列右邊：＋png／＋粒子／＋光源（摺著也在）', JSON.stringify(r.addBtns), JSON.stringify(['＋png', '＋粒子', '＋光源']));
    t.eq('摺著按＋光源：在錨點、沒有 look、自動打開並展開它', JSON.stringify(r.addLight), JSON.stringify([{light: {r: 120, color: '#ffcc88'}}, 3, '▾', 1]));
    t.check('複製光源零件：草稿保留完整設定、選取副本、undo／redo', r.partDuplicate);
    t.eq('光源零件勾擾動：寫進 light.flicker（預設）、sandbox 的燈跟著；取消勾拿掉', JSON.stringify(r.partFlicker), JSON.stringify([{i: 0.3, r: 0.1, xy: 2, hz: 8}, true, null]));
    t.eq('光源欄位寫進 light、狀態寫在零件上', JSON.stringify(r.setLight), JSON.stringify({light: {r: 90, color: '#ffcc88'}, look: 'on'}));
    t.eq('零件往前：順序換、展開的跟著', JSON.stringify(r.movePart), JSON.stringify([['Barrel', 'Crate', 90, 80], 2]));
    t.eq('刪零件：展開的收起', JSON.stringify(r.delPart), JSON.stringify([3, null]));
    t.eq('prefab 欄位：acts／左鍵動作／占地方塊', JSON.stringify(r.panel), JSON.stringify([['turn_on', 'turn_off'], 'turn_on', '32']));
    t.eq('prefab 欄位：api 一列一個（不進左鍵動作）', JSON.stringify(r.api), JSON.stringify(['fire_on']));
    t.eq('草稿中 undo：退草稿一步、prefab.json 不動', JSON.stringify(r.undoPf), JSON.stringify([{turn_on: 'on'}, true]));
    t.eq('儲存：寫 prefab.json、草稿結束、實例還選著', JSON.stringify(r.save), JSON.stringify([['Barrel', 'Crate', 80], 10, 'turn_on', null, 'f1']));
    t.check('儲存後全域 undo 一筆退回整份草稿', r.saveUndo);
    t.eq('光源零件沒選取＝沒有把手；選取＝點光源一個半徑把手在圈的右邊', JSON.stringify([r.lhNone, r.lhPos]), JSON.stringify([0, ['radius', 80, 0]]));
    t.eq('拖半徑把手：自動展開、右欄 r 即時＋黃框、燈即時變、還沒寫草稿', JSON.stringify(r.lhLive), JSON.stringify([2, '100', true, 100, null]));
    t.eq('放開寫草稿（light.r）、拿掉黃框、prefab.json 不動', JSON.stringify(r.lhDrop), JSON.stringify([{r: 100}, false, 1, true]));
    t.eq('聚光燈：半徑把手在中線末端＋弧兩端', JSON.stringify(r.lhSpot), JSON.stringify([['radius', 100, 0], ['arc', 71, -71], ['arc', 71, 71]]));
    t.eq('拖聚光燈半徑把手連 dir、拖弧端改 arc，各一筆 undo', JSON.stringify(r.lhSpotDrag), JSON.stringify([{r: 50, arc: 60, dir: 89}, 2]));
    t.eq('草稿裡的外部 png：sandbox 載原圖、pct 乘進 scale', r.sbFile, 'file|public/assets/textures/props/Crate.png');
    const [xpick, xpart, xbaked, xthumb, crate] = r.exit;
    t.check('儲存外部 png 零件：照 pct 烤進 textures/prefabs/forge/forge-Crate.png、改成 key', xpick === 'f1' && xbaked && xpart && !('pct' in xpart), JSON.stringify([xpick, xpart]));
    t.check('縮圖外框＝預設狀態看得到的 png 聯集', xthumb && xthumb.w >= Math.round(crate[0] / 2) && xthumb.h >= Math.round(crate[1] / 2), JSON.stringify([xthumb, crate]));
    t.eq('有草稿取消選取 → 取消：還選著、草稿還在', JSON.stringify(r.leaveCancel), JSON.stringify(['f1', true]));
    t.eq('有草稿取消選取 → 放棄：取消選取、prefab.json 不動', JSON.stringify(r.leaveDrop), JSON.stringify([null, null, true]));
    t.eq('有草稿取消選取 → 儲存：寫檔再取消選取', JSON.stringify(r.leaveSave), JSON.stringify([null, 'on']));
    t.eq('別處改了草稿那筆 → 用新的：草稿丟掉、讀到新內容', JSON.stringify(r.conflict), JSON.stringify([null, 'turn_off', 'on']));
    t.eq('面板點 prefab：放在右鍵位置、選起來、面板關', JSON.stringify(r.libPick), JSON.stringify([['forge', 48, 64, true], true]));

    // 組成
    const [cpf, cpart, cscene, cpick] = r.compose;
    t.eq('組成：零件相對錨點（第一個擺設）、跟著的粒子換成絕對再換相對、✎ 的另存成 <prefab>-<原 id>', JSON.stringify(cpf?.parts), JSON.stringify([{img: 'Barrel'}, {particle: 'brazier-campfire', y: -30}]));
    t.check('組成：算縮圖外框', !!cpf?.thumb, JSON.stringify(cpf));
    t.eq('組成：✎ 的內容寫進 particle.json', JSON.stringify(cpart), JSON.stringify({img: 'p-dot', speedY: -20}));
    t.eq('組成：原地換成實例、沒勾但跟著的光源改成絕對位置', JSON.stringify(cscene), JSON.stringify({map: 'sandbox', lights: [{key: 'l1', x: 210, y: 190, r: 120, color: '#ffcc88'}], prefabs: [{key: 'f1', prefab: 'brazier', x: 200, y: 200}]}));
    t.eq('組成：選起實例', cpick, 'f1');
    t.eq('undo 組成（含收尾）：一筆退回', JSON.stringify(r.composeUndo), JSON.stringify([null, null, 1, null]));
    t.check('redo 組成：連縮圖外框一起回來', r.composeRedo);
    const [tf, tb, tname, ttiles, tw, tgid, tsize, ttype, tprops, tsrc] = r.tiled;
    t.check('Tiled：每筆 prefab 有縮圖 png（textures/prefabs/prefab-<id>.png）', tf && tb, JSON.stringify(r.tiled));
    t.eq('Tiled：prefabs.tsj（name＝檔名、tile id 照產生順序）', JSON.stringify([tname, ttiles]), JSON.stringify(['prefabs', [[0, '../textures/prefabs/prefab-forge.png'], [1, '../textures/prefabs/prefab-brazier.png']]]));
    t.check('Tiled：tsj 圖大小＝縮圖外框', tw);
    t.check('Tiled：template gid＝那格、寬高＝縮圖外框', tgid && tsize, JSON.stringify(r.tiled));
    t.eq('Tiled：template 預設 type deco、屬性 prefab（PrefabId 下拉）、指 prefabs.tsj', JSON.stringify([ttype, tprops, tsrc]), JSON.stringify(['deco', [{name: 'prefab', propertytype: 'PrefabId', type: 'string', value: 'brazier'}], '../../tilesets/prefabs.tsj']));
    t.eq('改名：prefab.json＋場景實例', JSON.stringify(r.rename), JSON.stringify([['forge', 'fire_pit'], ['fire_pit']]));
    t.eq('改名：地圖的 template 路徑、物件的 prefab 屬性、template 檔名＋屬性、縮圖、tsj 圖（id 不變）', JSON.stringify(r.renameTiled),
         JSON.stringify(['../templates/prefabs/fire_pit.tj', 'fire_pit', true, false, 'fire_pit', true, false, [[1, '../textures/prefabs/prefab-fire_pit.png']]]));
    t.check('刪除：地圖在用就擋、列出來', r.delBlocked[0] && r.delBlocked[1].includes('maps/t.json'), JSON.stringify(r.delBlocked));
    t.eq('複製：一模一樣的新一筆＋template＋縮圖', JSON.stringify(r.dup), JSON.stringify([['forge', 'fire_pit', 'fire_pit-copy'], true, true, true]));
    t.eq('刪除沒人用的：prefab.json、template、縮圖、tsj 那格都拿掉', JSON.stringify(r.delCopy), JSON.stringify([false, false, false, false]));
    t.eq('undo 刪除：template、縮圖、tsj 那格照 prefab.json 重產', JSON.stringify(r.delUndoTiled), JSON.stringify([true, true, true, true]));
    t.eq('redo 刪除：再清掉', JSON.stringify(r.delRedoTiled), JSON.stringify([false, false, false, false]));
    t.eq('道具（item.json bb.prefab）在用：擋下、列出道具', JSON.stringify(r.itemBlock), JSON.stringify([true, true]));
    t.eq('改名：道具的 bb.prefab 一起改（寫 item.json）', JSON.stringify(r.itemRename), JSON.stringify(['ip2', 'ip2']));
    t.eq('undo 改名：道具的 bb.prefab 回去', r.itemRenameUndo, 'ip');
    t.eq('刪除：自己的零件圖搬到 .tbd/prefabs/<id>/、別處在用的留著', JSON.stringify(r.dcDel), JSON.stringify([true, false, true, true, false]));
    t.eq('undo 刪除：零件圖搬回、template 重產', JSON.stringify(r.dcUndo), JSON.stringify([true, true, false, true]));
    t.eq('redo 刪除：零件圖再搬走、template 清掉', JSON.stringify(r.dcRedo), JSON.stringify([true, false, true, false]));
    const [tBarrel, tLook, tRot, tNone] = r.thumbRule;
    t.check('縮圖範圍：包含別的狀態的 png', tLook.h > tBarrel.h && tLook.y < tBarrel.y, JSON.stringify(r.thumbRule));
    t.check('縮圖範圍：算旋轉後的外接框（轉 90° 寬高對調）', tRot.w === tBarrel.h && tRot.h === tBarrel.w, JSON.stringify(r.thumbRule));
    t.eq('縮圖範圍：只有停用的 png／光源＝沒有（用預設 32×32）', tNone, null);
    t.eq('縮圖圖：別的狀態的 png 不畫、畫不出東西＝半透明框；沒 look 的、預設狀態的照畫', JSON.stringify(r.thumbDraw), '[true,true,true,true]');
    t.eq('左欄圖示：沒草稿＝縮圖、有草稿＝即時合成', JSON.stringify(r.libIcon), '[false,true]');
    t.check('重產縮圖：範圍變了、地圖在用 → 提示偏移、一筆 undo', r.regen[0] && r.regen[1].includes('⚠ fire_pit') && r.regen[1].includes('maps/t.json') && r.regen[2] === 1, JSON.stringify(r.regen));
    t.check('重產縮圖：undo 回到舊範圍', r.regenUndo);

    // 11-22 拿掉的舊版移動錨點沒回來（新的是 ✥ 編輯錨點，見下面 ae*）
    t.eq('舊版移動錨點沒回來：右欄沒 dx 欄／模式下拉／標題、草稿沒有 dx、沒有 moveAnchor()', JSON.stringify(r.noAnchorEdit), JSON.stringify([null, null, false, false, 'undefined']));
    t.eq('草稿中拖實例：直接寫畫面位置、還在草稿、右欄 x 跟著', JSON.stringify(r.draftDrag), JSON.stringify([true, true, '230']));
    t.eq('儲存：prefab.json 寫草稿、實例位置不動', JSON.stringify(r.draftSave), JSON.stringify([[[-10, 0], [-10, -30]], -26, 230, null, true]));

    // 畫面互動
    t.eq('右鍵點零件列：展開、不選取、沒有模式下拉', JSON.stringify(r.openNoSel), JSON.stringify(['[]', 1, 0]));
    t.eq('再右鍵：收起', r.openToggle, null);
    t.eq('左鍵零件列：選取（切換、可多選）、列標 picked＝藍底、不展開', JSON.stringify(r.rSel), JSON.stringify(['[0,1]', 2, 'rgb(47, 109, 181)', null]));
    t.eq('再左鍵：取消選取那個', r.rUnsel, '[1]');
    t.eq('點勾選框不算選取', r.chkNoSel, '[1]');
    t.eq('取消選取實例再選回來：選取清掉、沒有展開', JSON.stringify(r.selDeselect), JSON.stringify(['[]', null]));
    t.eq('選中實例拖黃點＝拖實例：寫 scenes.json、不開草稿、還選著', JSON.stringify(r.selAnchorDrag), JSON.stringify([5, -3, null, 'f1']));
    t.eq('選中實例方向鍵＝移實例、不開草稿', JSON.stringify(r.selAnchorKey), JSON.stringify([6, null]));
    t.eq('零件沒選取：照常顯示、點不到', JSON.stringify(r.partShow), JSON.stringify([[], null, true]));
    t.eq('零件取消勾：草稿寫 off、sandbox 不建、取消選取也選不起來、列標灰、prefab.json 不動', JSON.stringify(r.partOff), JSON.stringify([true, false, '[]', '[]', true, null]));
    t.eq('png 停用：點選框退回粒子點、最少 32×32', JSON.stringify(r.boxNoPng), JSON.stringify([32, 32, 0, 0]));
    t.eq('選取的零件點得到：png 照外框、粒子照點、外面＝沒有', JSON.stringify(r.partAt), JSON.stringify([true, 0, 1, null]));
    t.eq('方向鍵：選取的零件一起移、連按一步 undo、實例不動；undo 回去', JSON.stringify(r.multiNudge), JSON.stringify([[-2, -2], 1, true, true]));
    t.eq('sandbox 拖一個選取的零件：選取的一起動、一筆 undo', JSON.stringify(r.multiDrag), JSON.stringify([[3, 3], 1]));
    t.eq('sandbox 回報點到零件：右欄展開、sandbox 畫外框＋占地方塊', JSON.stringify(r.inspect), JSON.stringify([0, {x: -26, y: -16, w: 32, h: 16}, true]));
    t.eq('拖展開的零件＋方向鍵：寫草稿（相對錨點）、prefab.json 不動', JSON.stringify(r.dragPart), JSON.stringify([{img: 'Barrel', x: -5, y: 2}, {img: 'Barrel', x: -10}]));
    t.eq('沒有模式下拉', r.modeBtn, 0);
    t.eq('方塊右鍵沒反應、點數字欄不算選取', r.boxNoToggle, '["grid"]');
    t.eq('方塊左鍵選取：4 邊中點把手、沒勾的（zone）點了沒反應、列標 picked、不記 localStorage', JSON.stringify(r.boxHandles), JSON.stringify([['gridl', 'gridr', 'gridt', 'gridb'], '["grid"]', true, null]));
    t.eq('把手點得到（容許幾 px）', r.boxHit, 'r');
    t.eq('拖右邊：草稿 w+10、prefab.json 不動；左邊拉不過右邊（最少 1px）', JSON.stringify(r.boxDrag),
         JSON.stringify([{x: -26, y: -16, w: 42, h: 16}, {x: 15, y: -16, w: 1, h: 16}, {x: -26, y: -16, w: 32, h: 16}]));
    t.eq('拖方塊一筆 undo', r.boxUndo, 32);
    t.eq('零件選取才拖得動', JSON.stringify(r.editPart), JSON.stringify([null, 0]));
    t.eq('點選順序：錨點＞選取的 png（png 蓋住錨點）、選取的粒子點＞錨點、沒選的點不搶', JSON.stringify(r.prio), JSON.stringify([true, 'inst', 'part1', 'inst']));
    t.eq('JSON 鈕：切成整筆 JSON（不含 thumb、零件清單藏起來）', JSON.stringify(r.pfJson), JSON.stringify(['表單', false, false, true]));
    t.eq('JSON 有錯：不套用、留原文、標 ⚠', JSON.stringify(r.pfJsonBad), JSON.stringify([true, '{ "lab": ', true]));
    t.eq('JSON 沒錯：整筆換進草稿、thumb 保留、清掉錯誤、prefab.json 不動', JSON.stringify(r.pfJsonApply), JSON.stringify([true, null, false, 'JSON改']));
    t.check('JSON 改了 undo：退草稿一步、框跟著', r.pfJsonUndo);
    t.eq('再按：切回表單', r.pfJsonOff, 'JSON');
    t.eq('weight 欄寫草稿、＋點＝{0,0} 自動選取、sandbox 畫、列反白', JSON.stringify(r.ptAdd), JSON.stringify([10, [{x: 0, y: 0}], 1, true]));
    t.eq('按住選取的互動點＝拖它', r.ptGrab, 0);
    t.eq('拖互動點 Shift 吸格子中心、放開寫草稿（prefab.json 不動）', JSON.stringify(r.ptDrag), JSON.stringify([true, null, null]));
    t.eq('互動點在 grid 裡：weight 10 不標、沒寫（1000）標 ⚠（weight 欄＋互動點標題）', JSON.stringify(r.ptWarn), JSON.stringify([false, true, true]));
    t.eq('weight 下限 −1：−5 夾成 −1、欄位 min −1、互動點在 grid 裡標 ⚠', JSON.stringify(r.wNeg), JSON.stringify([-1, '-1', true]));
    t.eq('✕ 拿掉一點、選取跟著往前', JSON.stringify(r.ptDel), JSON.stringify([[{x: 0, y: 0}], true]));
    t.check('Esc 清互動點選取', r.ptEsc);
    t.eq('✥ 編輯錨點：按下亮起、sandbox 準星點得到', JSON.stringify(r.aeOn), JSON.stringify([true, true]));
    t.check('編輯錨點：按準星＝搬錨點（不是拖實例）', r.aeDrag);
    {
        const [ad, parts, gx, pts, gy, diskSame, xField, adLab] = r.aeDraft;
        t.check('編輯錨點：草稿 ad (5,-3)、零件 x-5 y+3、grid／pts x-5、實例畫在 +ad、scenes.json 不動、位置欄＝畫面位置、標草稿搬了',
            JSON.stringify(ad) === '{"x":5,"y":-3}' && parts.every(([x, y]) => x === -5 && y === 3) && gx === -5 && pts.every(x => x === -5) && gy === -3 && diskSame && xField && adLab,
            JSON.stringify(r.aeDraft));
    }
    t.eq('編輯錨點：方向鍵 ←＝ad.x 4，undo 回 5', JSON.stringify([r.aeKey, r.aeUndo]), JSON.stringify([4, 5]));
    t.eq('編輯錨點：儲存＝scenes.json 實例 +ad、thumb 跟著挪、畫面不動', JSON.stringify(r.aeSave), JSON.stringify([null, 5, -3, -5, true]));
    t.eq('編輯錨點：undo 儲存＝scenes.json＋prefab.json 一起回去', JSON.stringify(r.aeSaveUndo), JSON.stringify([true, true]));
    t.eq('編輯錨點：Esc 關（實例還選著）', JSON.stringify(r.aeOff), JSON.stringify([false, false, 'f1']));
    t.eq('hover 外框＋填色：遊戲 hover＝ring 帶填色 0.3；沒有 👁 預覽鈕', JSON.stringify(r.hvOn), JSON.stringify([0.3, 0.3, false]));
    t.check('hover 關掉：ring 拿掉', r.hvOff);
    t.eq('測試互動：沒有例外', r.tmErr ?? null, null);
    t.eq('測試互動：勾之前沒 zone 互動、沒勾', JSON.stringify(r.tmPre), JSON.stringify([false, false]));
    t.eq('測試互動勾起來：選取不變、有 zone 的可互動', JSON.stringify(r.tmOn), JSON.stringify(['f1', true]));
    t.eq('測試互動：可互動的實例不畫 sandbox 虛框', JSON.stringify(r.tmNoDash), JSON.stringify([0, 'f1']));
    t.check('測試互動：zone pointerover＝遊戲 hover 外框', r.tmHover);
    t.eq('測試互動：zone 裡左鍵照常選取＋拖，不做遊戲的左鍵動作', JSON.stringify(r.tmLeft), JSON.stringify(['f1', true, 'off']));
    t.eq('測試互動取消勾：重建、zone 拿掉', JSON.stringify(r.tmOff), JSON.stringify([false, false]));
    t.eq('hover 選外框＝拿掉欄位、prefab.json 不動（草稿）', JSON.stringify(r.hvNone), JSON.stringify([true, null]));
    t.eq('usage：下拉有 usage.json 的 key、沒寫＝deco、沒有能力勾選', JSON.stringify(r.clsOpts), JSON.stringify([true, 'deco', false]));
    t.eq('usage chop：列 tool／hits／drop（＋數量）／respawn', JSON.stringify(r.chopParams), JSON.stringify([true, true, true, true, true]));
    t.check('usage chop：沒有 look full 的零件＝⚠', r.chopWarn);
    t.eq('tool 下拉＝item.json 的 cat_sub', r.toolOpts, ',axe,hammer');
    t.eq('屬性區每個欄名都有說明（hover）；chop 參數照 caps.js 的 pfDes', JSON.stringify(r.kdChop), JSON.stringify([true, true, true, true]));
    t.eq('drop 選道具＝{id, count:1}', JSON.stringify(r.chopDrop), JSON.stringify({id: 'wood', count: 1}));
    t.eq('drop 是按鈕（不是原生下拉）、沒填＝（沒有）、沒有 ✕', JSON.stringify(r.dropBtn), JSON.stringify(['BUTTON', '（沒有）', false]));
    t.eq('drop 挑完：挑選器關掉、按鈕顯示 wood、有 ✕', JSON.stringify(r.dropPicked), JSON.stringify([true, true, true]));
    t.eq('drop ✕ 清掉＝（沒有）', r.dropClear, '（沒有）');
    t.eq('drop 沒填：挑選器沒有框起來的', r.dropNoCur, true);
    t.eq('drop 有填：挑選器切到它的分類、框起目前那個、捲到看得到', JSON.stringify(r.dropCur), JSON.stringify(['wood', 1, true, true]));
    t.eq('usage：寫草稿、sandbox 實例不掛元件、prefab.json 不動', JSON.stringify(r.clsSb), JSON.stringify([0, 'view', null]));
    t.eq('左鍵動作下拉：沒設定（標 usage 的預設）／none／能力動作、選了寫草稿', JSON.stringify(r.daWell), JSON.stringify([',none,drink,fill', true, 'fill']));
    t.eq('左鍵動作：換 usage 清掉不屬於的、沒 usage 預設照順序', JSON.stringify(r.daDrop), JSON.stringify([null, ',none,chop', false]));
    t.eq('左鍵動作：none 換 usage 留著、不認識的標 ⚠', JSON.stringify([r.daNone, r.daBad]), JSON.stringify(['none', ['nope', true]]));
    t.eq('換 usage：清掉不屬於的參數、列新 usage 的', JSON.stringify(r.clsSwitch), JSON.stringify([null, null, true, false, true]));
    t.eq('usage 選 deco＝拿掉欄位、沒有參數', JSON.stringify(r.clsNone), JSON.stringify([true, true]));
    t.check('被子：usage 沒有 bed＝沒有被子勾', r.blDeco);
    t.eq('被子：勾第二片＝🛏、底下有床不 ⚠', JSON.stringify(r.bl1), JSON.stringify(['false,true', JSON.stringify([[false, false], [true, false]])]));
    t.eq('被子：再勾第一片＝取消第二片、最底下 ⚠', JSON.stringify(r.bl0), JSON.stringify(['true,false', JSON.stringify([[true, true], [false, false]])]));
    t.eq('被子：換成沒有 bed 的 usage 清掉旗標', r.blClear, 'false,false');
    t.eq('hover 外框對話框：底圖預設勾＝預設狀態的 png', JSON.stringify(r.hpLayers[0]), JSON.stringify(r.hpLayers[1]));
    t.eq('hover 外框：頂點吸整數、Shift 吸世界格線交點、點第一點閉合', JSON.stringify(r.hpPts), JSON.stringify([true, r.hpExp]));
    t.eq('hover 外框：確定進草稿（prefab.json 不動）、右欄顯示點數', JSON.stringify(r.hpDraft), JSON.stringify([true, null, '多邊形 4 點']));
    t.check('hover 外框：搬錨點時多邊形反向挪', r.hpShift);
    t.eq('hover 外框：清掉＝拿掉多邊形、反灰', JSON.stringify(r.hpClearBtn), JSON.stringify([false, null, true]));
    t.check('hover 外框：取消不動', r.hpCancel);
    t.check('hover 外框：✕ 拿掉欄位', r.hpClear);
    t.eq('（前置）屬性區摺起來', r.propsFolded, true);
    t.eq('拖方塊下邊中：屬性自動打開、h 跟著變＋黃框（w 不亮）、草稿還沒寫', JSON.stringify(r.boxLive), JSON.stringify(['24', true, false, 16]));
    t.eq('放開：黃框拿掉、草稿寫進去', JSON.stringify(r.boxLiveEnd), JSON.stringify([0, 24]));
    t.eq('拖 edit 零件中：自動展開、x/y 跟著變＋黃框、草稿還沒寫', JSON.stringify(r.partLive), JSON.stringify([0, '2', '5', true, -5]));
    t.eq('放開：黃框拿掉、零件位置寫進草稿', JSON.stringify(r.partLiveEnd), JSON.stringify([0, 2, 5]));
    t.eq('Esc 第一次：收起零件、實例還選著', JSON.stringify(r.esc1), JSON.stringify([null, 'f1']));
    t.eq('有選取的零件時 Del：刪選取的（草稿）、展開的收起、實例還在', JSON.stringify(r.delKey), JSON.stringify([1, null, 'f1']));
    t.eq('展開零件自動捲：表單比右欄高＝那一列貼頂', JSON.stringify(r.scrollTall), JSON.stringify([true, true]));
    t.eq('展開的零件沒換、只是重畫：不捲', r.scrollStay, 0);
    t.eq('放得下的表單：捲到列跟表單底部都看得到', JSON.stringify(r.scrollFit), JSON.stringify([true, true, true]));
    t.eq('[新增] 撞名：擋下、不加零件', JSON.stringify(r.dupPid), JSON.stringify([0, true]));
    t.eq('＋粒子選 [新增]：{particle: 新 id}、沒有 def、展開、下拉停在新 id、範本在草稿副本、標「新的」、嵌粒子表單、particle.json 還沒有、sandbox 照副本',
         JSON.stringify(r.newPid), JSON.stringify(['fire_pit-smoke', false, true, 'fire_pit-smoke', true, true, true, null, true]));
    t.eq('粒子內容摺起來：標題＋按鈕留著、表單藏、記住；再點展開', JSON.stringify(r.pFold), JSON.stringify(['▸', true, '另存新 id…', false, true, '▾', true]));
    t.eq('換成庫的 id：不問、變 {particle}、只有自己用', JSON.stringify(r.toLib), JSON.stringify([{particle: 'fire-charge'}, 'fire-charge', 1]));
    t.eq('edit 粒子零件拖 zone 框線：改那個 id 的草稿副本、零件不變、prefab.json／particle.json 不動、sandbox 照副本', JSON.stringify(r.zoneDrag),
         JSON.stringify([{particle: 'fire-charge'}, true, 2, 0, true]));
    t.eq('另存新 id：帶著草稿改過的內容、零件改用新 id', JSON.stringify(r.fork), JSON.stringify([{particle: 'fire_pit-charge'}, 10]));
    t.eq('儲存：prefab.json＋particle.json 一起寫，只寫還有零件在用的粒子', JSON.stringify(r.savePs), JSON.stringify([null, {particle: 'fire_pit-charge'}, 10, 0, false]));
    t.eq('別處改了草稿碰過的粒子：問（列出粒子 id）、保留＝草稿副本還在、讀到新內容', JSON.stringify(r.pConflict), JSON.stringify([true, 3, 5]));
    t.check('（前置）零件取消勾：sandbox 不建', r.hideBefore);
    t.eq('Esc 第二次：取消選取（有草稿先問，放棄）、sandbox 不畫記號', JSON.stringify(r.esc2), JSON.stringify([null, null, 2, true]));
    t.check('取消選取放棄草稿：停用的零件回來', r.unhide);
});
