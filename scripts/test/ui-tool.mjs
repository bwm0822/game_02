// 介面分頁（tools/ui）＋ /?uilab 預覽：OPFS 當專案根目錄，驗證清單／節點樹、預覽建出面板＋選取框、表單改欄位立刻寫檔、新增／搬移／刪除節點、樣板改名連帶改 list、undo
import {run} from './harness.mjs'
import fs from 'fs'

// 固定的 ui.json：斷言寫死 inv 的節點路徑，跟著真的版面走會一調就壞
const UI_JSON = fs.readFileSync(process.env.UI_JSON ?? './scripts/test/fixtures/ui-tool.json', 'utf8');
const LOCAL = fs.readFileSync('./public/assets/json/local.json', 'utf8');
const PANEL_IDS = [JSON.parse(UI_JSON).panels, JSON.parse(UI_JSON).templates].flatMap(Object.keys).join();
// 只帶固定 ui.json 裡有面板的 class：之後新增的面板 class 不屬於這份固定版面，帶進來會變成「ui.json 沒有面板 X」
const UI_SRC = Object.fromEntries(fs.readdirSync('./src/ui').map(f => [f, fs.readFileSync(`./src/ui/${f}`, 'utf8')])
    .filter(([, s]) => (s.match(/\{ui:'([^']+)'/) ?? [])[1] in JSON.parse(UI_JSON).panels));
const ROLE = fs.readFileSync('./public/assets/json/role.json', 'utf8');

run('ui-tool', async t => {
    await t.page.goto(new URL('tools/#ui', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__ui);

    const r = await t.page.evaluate(async (UI_JSON, LOCAL, UI_SRC, ROLE) => {
        const T = window.__tools, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f, n = 400) => {for (let i = 0; i < n && !await f(); i++) await sleep(25); return f();};
        const win = T.S.frames.ui.contentWindow, U = win.__ui, doc = win.document;

        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        await write(json, 'item.json', '{}');
        await write(json, 'ui.json', UI_JSON);
        await write(json, 'local.json', LOCAL);
        await write(json, 'role.json', ROLE);
        await write(await dir(proj, 'public', 'assets', 'lang'), 'en.json', '{}');
        localStorage.removeItem('tools.ui.view');
        for (const [f, s] of Object.entries(UI_SRC)) await write(await dir(proj, 'src', 'ui'), f, s);
        // 工具正在寫的時候讀會 NotReadableError，重試
        const diskText = async (f = 'ui.json') => {for (let i = 0; ; i++) {try {return await (await (await json.getFileHandle(f)).getFile()).text();} catch (e) {if (i > 20) throw e; await sleep(25);}}};
        const rawDisk = async () => JSON.parse(await diskText());
        // 按儲存才寫檔：舊的斷言都是「改完看硬碟」，先把所有草稿存掉再讀
        const disk = async () => {await U.saveAll(); return rawDisk();};
        const docRow = (id) => doc.querySelector(`.docs .item[data-id="${id}"]`);
        const askBtn = async (v) => {const d = doc.getElementById('dlgAsk'); await until(() => d.open); const msg = d.querySelector('.body').textContent; d.querySelector(`.buttons button[value="${v}"]`).click(); return msg;};

        localStorage.removeItem('tools.ui.sel');
        await T.setProject(proj);
        if (!await until(() => doc.querySelector('.docs .item[data-id="inv"]'))) throw new Error(`清單沒有 inv：${doc.getElementById('ldocs').textContent}｜${doc.getElementById('status').textContent}｜${JSON.stringify(win.__warns ?? [])}`);
        const lab = () => doc.getElementById('game').contentWindow.__ul;
        await until(() => U.S.ready && lab(), 600);
        // tag 面板｜樣板：一次只列一種、＋跟著 tag、記 tools.ui.tab、手動切不動預覽
        const tabBtn = (k) => doc.querySelector(`#ldocs .tab[data-tab="${k}"]`);
        const ids = () => [...doc.querySelectorAll('.docs .item')].map(e => e.dataset.id);
        const pIds = ids();
        out.tab0 = [U.tab(), tabBtn('panel').classList.contains('on'), tabBtn('panel').querySelector('.n').textContent, doc.querySelector('#ldocs .sec > button:last-child').title];
        tabBtn('template').click();
        out.tab1 = [U.tab(), win.localStorage.getItem('tools.ui.tab'), ids().every(id => id in U.S.ui.templates), doc.querySelector('#ldocs .sec > button:last-child').title.startsWith('新增樣板'), U.S.open.length];
        out.list = [...pIds, ...ids()].join();
        tabBtn('panel').click();
        out.noIssue = U.S.issues.length;
        out.start = [U.S.open.length, lab()._P.length, doc.getElementById('tree').textContent, doc.querySelectorAll('.docs .item.sel, .docs .item.open').length];

        doc.querySelector('.docs .item[data-id="inv"]').click();
        await until(() => lab()._frame && lab()._id === 'inv');
        out.tree = doc.querySelectorAll('#tree .item').length;
        out.built = [lab()._frame.constructor.name, lab()._objs.size, lab()._frame.$type('equip').length];

        // 點節點 → 預覽的選取框
        doc.querySelector('#tree .item[data-path="1"]').click();
        await until(() => lab()._sel === '1');
        out.selBox = lab()._g.commandBuffer.length > 0;
        out.form = doc.getElementById('rtitle').textContent.startsWith('panel');

        // 表單改 id → 草稿（不寫檔、左欄 ● 儲存 取消）→ Ctrl+S 存目前的、短節點一行
        const idInp = doc.querySelector('#right input[placeholder^="程式用"]');
        idInp.value = 'eqbox';
        idInp.dispatchEvent(new Event('change'));
        await sleep(100);
        const marks = (id) => ['.dirty', '.save', '.cancel', '.stale'].map(s => !!docRow(id)?.querySelector(s));
        out.draft = [(await rawDisk()).panels.inv.children[1].id === 'eqbox', ...marks('inv'), U.S.ui.panels.inv.children[1].id];
        win.dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}));
        await until(async () => (await rawDisk()).panels.inv.children[1].id === 'eqbox');
        await until(() => !docRow('inv').querySelector('.dirty'));
        out.idSaved = (await rawDisk()).panels.inv.children[1].id;
        out.savedMarks = marks('inv');
        out.compact = (await diskText()).includes('{"type": "equip", "slot": 1, "cat": "HELMET"}');
        // 存完 undo 還在：退一步＝又變未存、redo＝回到存的樣子
        U.undoRedo(true);
        out.undoAfterSave = [U.S.ui.panels.inv.children[1].id !== 'eqbox', marks('inv')[0]];
        U.undoRedo(false);
        out.redoClean = marks('inv')[0];
        // 取消：問 → 放棄＝回硬碟、清掉 undo
        await U.edit(ui => {ui.panels.inv.children[1].id = 'zzz';});
        const cancelMsg = (docRow('inv').querySelector('.cancel').click(), await askBtn('ok'));
        await until(() => !docRow('inv').querySelector('.dirty'));
        out.cancel = [cancelMsg.includes('放棄 inv 的修改'), U.S.ui.panels.inv.children[1].id, U.undoOf('panels.inv').length];
        // 新增面板＝草稿，取消＝不見
        await U.edit(ui => {ui.panels.pz = {children: []};});
        out.newDraft = [marks('pz')[0], 'pz' in (await rawDisk()).panels];
        docRow('pz').querySelector('.cancel').click();
        out.newCancel = (await askBtn('ok')).includes('還沒存過');
        await until(() => !docRow('pz'));
        // 硬碟那筆在別處改過：左欄 ⚠、儲存問覆蓋
        await U.edit(ui => {ui.panels.inv.children[1].id = 'mine';});
        const ext = await rawDisk();
        ext.panels.inv.children[1].id = 'theirs';
        await write(json, 'ui.json', JSON.stringify(ext, null, 2));
        await U.reload();
        out.stale = [marks('inv')[3], U.S.ui.panels.inv.children[1].id];
        docRow('inv').querySelector('.save').click();
        out.overwrite = (await askBtn('ok')).includes('別處改過');
        await until(async () => (await rawDisk()).panels.inv.children[1].id === 'mine');
        await until(() => !docRow('inv').querySelector('.dirty'));
        await U.edit(ui => {ui.panels.inv.children[1].id = 'eqbox';});
        await disk();

        // 新增節點（直接改資料走 edit）→ 搬到最前面 → 刪除
        await U.edit(ui => {ui.panels.inv.children.push({type: 'text', id: 'hello', text: '嗨'});});
        await until(() => lab()._frame?.$('hello'));
        out.added = lab()._frame.$('hello')?.text;
        await U.moveNode([4], [0], 'before');
        out.moved = (await disk()).panels.inv.children[0].id;
        out.movedSel = U.S.path.join('.');

        // 樣板：新增、list 指過去、改名連帶改
        await U.edit(ui => {ui.templates.row = {type: 'panel', children: [{type: 'text', id: 'name'}]}; ui.panels.inv.children.push({type: 'list', id: 'ls', item: 'row'});});
        await until(() => lab()._frame?.$('ls'));
        out.listRows = lab()._frame.$('ls').getElement('items').length;
        out.issues1 = U.S.issues.map(x => x.msg).join('|');

        // undo 各自一疊：目前是 inv → 退掉 list（樣板 row 是自己的，不跟著退）、再退搬移、redo 一次
        await U.undoRedo(true);
        out.undo1 = [(await disk()).panels.inv.children.some(c => c.id === 'ls'), !!(await disk()).templates.row];
        await U.undoRedo(true);
        out.undo2 = (await disk()).panels.inv.children.findIndex(c => c.id === 'hello');
        await U.undoRedo(false);
        out.redo = (await disk()).panels.inv.children[0].id;
        await U.dropDoc('template', 'row');

        // 刪除節點（Del）
        U.selectNode([0]);
        win.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete'}));
        await until(async () => !(await disk()).panels.inv.children.some(c => c.id === 'hello'));
        out.deleted = !(await disk()).panels.inv.children.some(c => c.id === 'hello');

        // cat 下拉勾選：勾 RING、取消 HELMET（一次打開＝一步 undo）；全不勾＝刪欄位＋警告
        const catAt = async () => (await disk()).panels.inv.children[1].children[0].children[0].children[0].cat;
        U.selectNode([1, 0, 0, 0]);
        const catBtn = () => doc.querySelector('#right .catbtn');
        await until(() => catBtn());
        out.catBtn = catBtn().textContent;
        const tick = async (k, on) => {const b = doc.querySelector(`.catpop input[data-cat="${k}"]`); b.checked = on; b.dispatchEvent(new Event('change')); await doc.querySelector('.catpop').done;};
        catBtn().click();
        out.catRows = [...doc.querySelectorAll('.catpop label')].map(l => l.textContent).join('|');
        const undoN = U.undoOf().length;
        await tick('RING', true);
        await tick('BOOTS', true);
        await tick('HELMET', false);
        out.catSet = await catAt();
        out.catSteps = U.undoOf().length - undoN;
        await U.undoRedo(true);
        out.catUndo = await catAt();
        catBtn().click();
        await tick('HELMET', false);
        out.catNone = [await catAt(), catBtn().textContent, U.S.issues.some(x => x.msg.startsWith('equip 沒寫 cat'))];
        await U.undoRedo(true);
        out.catBack = await catAt();

        // ---------- 畫面上（UiLab）----------
        const L = lab();
        const ptr = (x, y, o = {}) => ({worldX: x, worldY: y, x: o.sx ?? x, y: o.sy ?? y, downTime: o.t ?? performance.now(), rightButtonDown: () => !!o.right, middleButtonDown: () => !!o.mid, event: {altKey: !!o.alt, shiftKey: !!o.shift, clientX: x, clientY: y}});
        const center = (p) => {const b = L._objs.get(p).getBounds(); return [b.centerX, b.centerY];};
        const click = (p, o = {}) => {const [x, y] = center(p); L._down(ptr(x, y, {...o, t: (o.t ?? 0) + performance.now() + 1000})); L._up(ptr(x, y));};
        await until(() => L._id === 'inv' && L._objs.get('1.0.0.0'));

        // 點選＝最深的節點；Alt＝上一層
        L._last = null;
        click('1.0.0.1');
        await until(() => U.S.path?.join('.') === '1.0.0.1');
        out.pick = U.S.path.join('.');
        L._last = null;
        click('1.0.0.1', {alt: true});
        await until(() => U.S.path?.join('.') === '1.0.0');
        out.alt = U.S.path.join('.');

        // hover 畫藍框＋標籤
        L._move(ptr(...center('3')));
        out.hover = [L._hover?.path, L._tag.visible, L._tag.text];

        // 拖曳：頭盔拖到靴子下面＝左欄最後
        L._last = null;
        const [hx, hy] = center('1.0.0.0'), bb = L._objs.get('1.0.0.2').getBounds();
        L._down(ptr(hx, hy, {t: performance.now() + 5000}));
        L._move(ptr(hx, hy + 20));
        L._move(ptr(bb.centerX, bb.bottom - 3));
        out.dropAt = L._drag?.at && [L._drag.at.to, L._drag.at.index];
        L._up(ptr(bb.centerX, bb.bottom - 3));
        await until(async () => (await disk()).panels.inv.children[1].children[0].children[0].children.at(-1).cat === 'HELMET');
        out.dragged = (await disk()).panels.inv.children[1].children[0].children[0].children.map(c => c.cat).join();
        out.dragSel = U.S.path.join('.');

        // 把手：測試自己加的 rect（80×80，根節點最後）右下角拉 +20／+10
        await U.edit(ui => {ui.panels.inv.children.push({type: 'rect', id: 'rz', width: 80, height: 80});});
        const RZ = String((await disk()).panels.inv.children.length - 1);
        const rzNode = async () => (await disk()).panels.inv.children[Number(RZ)];
        await until(() => lab()._objs.get(RZ));
        L._last = null;
        click(RZ);
        await until(() => L._sel === RZ);
        const rb = L._objs.get(RZ).getBounds();
        L._last = null;
        L._down(ptr(rb.right, rb.bottom, {t: performance.now() + 9000}));
        out.resizing = L._rs?.edge;
        L._move(ptr(rb.right + 20, rb.bottom + 10));
        L._up(ptr(rb.right + 20, rb.bottom + 10));
        await until(async () => (await rzNode()).width === 100);
        const rn = await rzNode();
        out.resized = [rn.width, rn.height];

        // 鏡頭：預設符合、1:1、滾輪以游標為中心、中鍵平移、把手命中照螢幕 px、符合
        const V = L._view, W = L.scale.width, H = L.scale.height;
        out.fit0 = [V.fit, Math.abs(V.zoom - Math.min(W / 1024, H / 768)) < 1e-6, doc.getElementById('zoomPct').textContent === `${Math.round(V.zoom * 100)}%`];
        doc.getElementById('btnZoom1').click();
        await until(() => V.zoom === 1);
        out.z1 = [V.zoom, V.fit, Math.round(V.cx), Math.round(V.cy), doc.getElementById('zoomPct').textContent];
        const under = (sx, sy) => [V.cx + (sx - W / 2) / V.zoom, V.cy + (sy - H / 2) / V.zoom];
        const w0 = under(100, 80);
        L._zoomAt(3, 100, 80);
        const w1 = under(100, 80);
        out.wheel = [V.zoom, Math.abs(w0[0] - w1[0]) < 1e-6 && Math.abs(w0[1] - w1[1]) < 1e-6];
        const c0 = [V.cx, V.cy];
        L._down(ptr(0, 0, {mid: true, sx: 200, sy: 200}));
        L._move(ptr(0, 0, {sx: 230, sy: 170}));
        L._up(ptr(0, 0));
        out.pan = [Math.round((c0[0] - V.cx) * 3), Math.round((c0[1] - V.cy) * 3), L._pan, U.S.path.join('.') === RZ];
        L._sel = RZ;
        const hb = L._objs.get(RZ).getBounds();
        out.handle = [L._handle(hb.right + 5 / 3, hb.bottom), L._handle(hb.right + 7 / 3, hb.bottom)];
        doc.getElementById('btnFit').click();
        await until(() => V.fit);
        out.fit1 = [V.fit, Math.abs(V.zoom - Math.min(W / 1024, H / 768)) < 1e-6, V.cx, V.cy];

        // 右鍵＝分頁的右鍵選單
        await until(() => lab()._objs.get('3'));
        const [sx, sy] = center('3');
        L._down(ptr(sx, sy, {right: true}));
        await until(() => doc.querySelector('.ctxmenu'));
        out.menu = [U.S.path.join('.'), [...doc.querySelectorAll('.ctxmenu button')].map(b => b.textContent).includes('包一層 panel')];
        win.dispatchEvent(new PointerEvent('pointerdown'));

        // 雙擊標題列（lab bag）→ 改 local.json；預覽跟著變
        L._last = null;
        const [tx, ty] = center('0');
        const t0 = performance.now() + 20000;
        L._down(ptr(tx, ty, {t: t0})); L._up(ptr(tx, ty));
        L._down(ptr(tx, ty, {t: t0 + 100}));
        const dlg = doc.getElementById('dlgAsk');
        await until(() => dlg.open);
        out.dblMsg = dlg.querySelector('.body').textContent.includes('lab＝bag');
        dlg.querySelector('.body input').value = '包包';
        dlg.querySelector('.buttons button[value="local"]').click();
        // 掛在 inv 的草稿：還沒寫 local.json、預覽先變；別的面板再改同一個 key＝擋
        await until(() => lab()._frame?.getElement('top')?.getElement('label')?.getPlainText() === '包包');
        out.preview = lab()._frame?.getElement('top')?.getElement('label')?.getPlainText();
        out.localDraft = [JSON.parse(await diskText('local.json')).bag.lab, Object.keys(U.DOCS.get('panels.inv').locals).join()];
        const other = Object.keys(U.S.ui.panels).find(id => id !== 'inv');
        out.localBlock = [U.editLocal(`panels.${other}`, 'bag', 'X'), (win.__warns ?? []).splice(0).join().includes('inv 的草稿')];
        const localText = async () => {await U.saveAll(); return diskText('local.json');};
        await until(async () => JSON.parse(await localText()).bag.lab === '包包');
        out.localSaved = JSON.parse(await localText()).bag.lab;
        await U.undoRedo(true);
        out.localUndo = JSON.parse(await localText()).bag.lab;

        // 語言：qps 偽語系（只換預覽）→ 換回原文
        const label = () => lab()._frame?.getElement('top')?.getElement('label')?.getPlainText();
        const selLang = doc.getElementById('selLang');
        out.langs = [...selLang.options].map(o => o.value).join();
        selLang.value = 'qps'; selLang.dispatchEvent(new Event('change'));
        await until(() => label()?.startsWith('【'));
        out.qps = label();
        selLang.value = 'zh-TW'; selLang.dispatchEvent(new Event('change'));
        await until(() => label() === '背包');
        out.zh = label();

        // 帶入角色：真的 UiInv＋木偶 owner，背包格子照 show() 建
        const chk = doc.getElementById('chkOwner'), selOwner = doc.getElementById('selOwner');
        out.ownerDefault = selOwner.value;
        chk.checked = true; chk.dispatchEvent(new Event('change'));
        await until(() => lab()._frame?.constructor.name === 'UiInv', 600);
        out.real = [lab()._frame?.constructor.name, lab()._owner?.id, lab()._frame?.owner === lab()._owner];
        let slots = 0; lab()._frame?.$('bag').loop(() => slots++);
        out.slots = slots;
        out.realIdx = lab()._objs.size;

        // 遮罩表單：勾＝true、改 alpha／點外面關閉＝只寫不同的、alpha 連改一步 undo；預覽畫出來但點不到
        U.selectNode([]);
        const cv = (k) => doc.querySelector(`#right input[data-cover="${k}"]`);
        const coverOf = async () => (await disk()).panels.inv.cover;
        const set = async (k, v, want) => {const e = cv(k); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); await until(async () => JSON.stringify(await coverOf()) === JSON.stringify(want));};
        await until(() => cv('on'));
        out.coverOff = [cv('on').checked, cv('alpha').disabled];
        await set('on', true, true);
        const undoC = U.undoOf().length;
        await set('alpha', 0.3, {alpha: 0.3});
        await set('alpha', 0.5, {alpha: 0.5});
        await set('touchClose', false, {alpha: 0.5, touchClose: false});
        out.coverSet = await coverOf();
        out.coverSteps = U.undoOf().length - undoC;
        await until(() => lab()._frame?._con && lab()._frame.constructor.name === 'UiInv');
        const rect = lab()._frame._con.list[0];
        out.coverLab = [rect.fillAlpha, !!rect.input?.enabled];
        await set('alpha', 0, {touchClose: false});
        await set('touchClose', true, true);
        await set('on', false, undefined);
        out.coverGone = 'cover' in (await disk()).panels.inv;

        // 多開：p2（左上、空殼、一大塊蓋住 inv）；Ctrl＋點關著的列＝加開＋目前、Ctrl＋點開著的＝切成目前（拉到最上面）、點開著的＝關（最後打開的接手）、點關著的＝只留它
        await until(() => lab()._frame?.constructor.name === 'UiInv' && !lab()._frame._con);
        const invPt = center('3');
        const row = (id) => doc.querySelector(`.docs .item[data-id="${id}"]`);
        const ctrlClick = (id) => row(id).dispatchEvent(new MouseEvent('click', {bubbles: true, ctrlKey: true}));
        const cls = (id) => row(id).classList.contains('sel') ? 'sel' : row(id).classList.contains('open') ? 'open' : '';
        await U.edit(ui => {ui.panels.p2 = {anchor: 'left-top', children: [{type: 'rect', id: 'big', width: 2000, height: 2000}]};});
        await until(() => row('p2'));
        ctrlClick('p2');
        await until(() => lab()._P.length === 2 && lab()._id === 'p2');
        out.multi = [lab()._P.map(e => e.id).join(), U.S.sel.id, cls('inv'), cls('p2'), doc.querySelector('#tree .item .t').textContent, lab()._hitAny(...invPt)?.e.id];
        // 切到樣板 tag：面板 tag 上 ◦＝預覽裡還開著不是目前的；切回來就不畫
        doc.querySelector('#ldocs .tab[data-tab="template"]').click();
        out.tabOpen = [!!doc.querySelector('#ldocs .tab[data-tab="panel"] .topen'), U.S.open.length, U.S.sel.id];
        doc.querySelector('#ldocs .tab[data-tab="panel"]').click();
        out.tabOpen.push(!!doc.querySelector('#ldocs .tab[data-tab="panel"] .topen'));
        ctrlClick('inv');
        await until(() => lab()._id === 'inv');
        out.sw =[U.S.sel.id, cls('inv'), cls('p2'), lab()._hitAny(...invPt)?.e.id, lab()._P.length, lab()._P.find(e => e.id === 'inv').frame.constructor.name];
        // 預覽上點到 p2（inv 外面）＝切成 p2、選中那個節點
        const ib = lab()._bounds('');
        const px = ib.x > 40 ? 20 : ib.right + 20, py = 20;
        L._last = null;
        L._down(ptr(px, py, {t: performance.now() + 30000})); L._up(ptr(px, py));
        await until(() => U.S.sel?.id === 'p2');
        out.pickOther = [U.S.sel.id, U.S.path.join('.'), cls('p2'), cls('inv')];
        // Ctrl＋點目前的＝不動
        ctrlClick('p2');
        await new Promise(res => setTimeout(res, 100));
        out.ctrlCur = [U.S.open.map(o => o.id).join(), U.S.sel?.id, cls('p2')];
        // 改 p2 → 兩個都保持開著；關掉目前（p2）＝最後打開的（inv）接手；undo＝p2 自動打開並設為目前
        await U.edit(ui => {ui.panels.p2.children[0].width = 1999;});
        await until(() => lab()._P.length === 2 && lab()._id === 'p2');
        out.keep = [lab()._P.map(e => e.id).join(), lab()._id];
        row('p2').click();
        await until(() => lab()._P.length === 1 && lab()._id === 'inv');
        out.closeCur = [U.S.open.map(o => o.id).join(), U.S.sel?.id, U.S.path?.join('.'), lab()._id, cls('inv'), cls('p2')];
        await U.undoRedo(true, 'panels.p2');
        await until(() => lab()._id === 'p2');
        out.undoOpen = [U.S.open.map(o => o.id).join(), U.S.sel?.id, (await disk()).panels.p2.children[0].width];
        // 點開著、不是目前的＝關掉，目前的不變
        row('inv').click();
        await until(() => lab()._P.length === 1);
        out.closeOther = [U.S.open.map(o => o.id).join(), U.S.sel?.id, lab()._id, cls('inv')];
        // 沒按 Ctrl 點關著的＝只留它（p2 關掉）
        row('inv').click();
        await until(() => lab()._P.length === 1 && lab()._id === 'inv');
        out.only = [U.S.open.map(o => o.id).join(), U.S.sel?.id, cls('p2')];
        // Ctrl＋點關著的＝加開，再刪掉目前的 p2＝inv 接手
        ctrlClick('p2');
        await until(() => lab()._P.length === 2 && lab()._id === 'p2');
        await U.dropDoc('panel', 'p2');
        await until(() => lab()._P.length === 1 && lab()._id === 'inv');
        out.delOpen = [U.S.open.map(o => o.id).join(), U.S.sel?.id];
        chk.checked = false; chk.dispatchEvent(new Event('change'));
        await until(() => lab()._frame?.constructor.name === 'LabFrame');
        out.back = lab()._frame?.constructor.name;

        // 翻譯分頁的 ↗：goto [kind, id]
        await U.edit(ui => {ui.templates.row9 = {type: 'panel', children: []};});
        win.postMessage({type: 'goto', path: ['template', 'row9']}, '*');
        await until(() => U.S.sel?.id === 'row9');
        out.goto = U.S.sel && `${U.S.sel.kind}.${U.S.sel.id}`;
        await until(() => lab()._id === 'row9');
        out.tplOnly = [U.S.open.map(o => o.id).join(), lab()._P.length];
        // 目前的換成另一種＝tag 跟過去；手動切走、目前的沒換人＝不拉回
        out.tabFollow = [U.tab()];
        U.select({kind: 'panel', id: 'inv'});
        await until(() => lab()._id === 'inv');
        out.tplGone = U.S.open.map(o => o.id).join();
        out.tabFollow.push(U.tab());
        doc.querySelector('#ldocs .tab[data-tab="template"]').click();
        await U.edit(ui => {ui.panels.inv.children[1].tabtest = 1;});
        U.selectNode([1]);
        out.tabFollow.push(U.tab(), !!doc.querySelector('#ldocs .tab[data-tab="panel"] .tdirty'), !!doc.querySelector('.docs .item[data-id="inv"]'));
        await U.undoRedo(true, 'panels.inv');
        out.tabFollow.push(U.isDirty(U.DOCS.get('panels.inv')));
        doc.querySelector('#ldocs .tab[data-tab="panel"]').click();

        // 選樣板 → 預覽建樣板
        await U.edit(ui => {ui.templates.row2 = {type: 'panel', children: [{type: 'rect', id: 'box', width: 40, height: 30}]};});
        U.select({kind: 'template', id: 'row2'});
        await until(() => lab()._id === 'row2' && lab()._objs.get('0'));
        out.tpl = [lab()._objs.get('0').width, lab()._objs.get('0').height];

        // ---------- 面板裡就地編樣板（路徑段 't'）----------
        try {
        await U.edit(ui => {
            ui.templates.trow = {type: 'panel', orientation: 'x', children: [{type: 'text', id: 'nm', text: '名'}, {type: 'rect', id: 'bx', width: 20, height: 10}]};
            ui.panels.tp = {anchor: 'center-center', orientation: 'y', children: [{type: 'text', text: '標'}, {type: 'list', id: 'ls', item: 'trow', orientation: 'y'}]};
        });
        U.select({kind: 'panel', id: 'tp'});
        await until(() => lab()._id === 'tp' && lab()._cur.all.get('1.t.0')?.length === 3);
        const TL = lab(), trow = (p) => doc.querySelector(`#tree .item[data-path="${p}"]`);
        out.tTree = [!!trow('1.t'), !!trow('1.t.0'), !!trow('1.t.1'), trow('1.t').classList.contains('tpl'), trow('1.t').querySelector('.tplmark')?.textContent, trow('0').classList.contains('tpl')];
        out.tIdx = [TL._cur.all.get('1.t.0').length, TL._objs.size === doc.querySelectorAll('#tree .item').length, TL._label('1.t')];
        // 點第 2 列的 nm（第 3 列貼著根面板下緣的把手）→ 選到樣板節點、記第幾列；Alt 往上跨過界線
        const at = (p, i) => {const b = TL._cur.all.get(p)[i].getBounds(); return [b.centerX, b.centerY];};
        const atL = (p, i) => {const b = TL._cur.all.get(p)[i].getBounds(); return [b.left + 1, b.top + 1];};
        const tclick = (xy, o = {}) => {TL._last = null; TL._down(ptr(...xy, {...o, t: performance.now() + 1000})); TL._up(ptr(...xy));};
        tclick(at('1.t.0', 1));
        await until(() => U.S.path?.join('.') === '1.t.0');
        out.tPick = [U.S.path.join('.'), TL._selI, doc.getElementById('rtitle').textContent.startsWith('⧉ 樣板 trow'), trow('1.t.0').classList.contains('sel')];
        out.tPickTab = U.tab();
        tclick(atL('1.t.0', 1), {alt: true});
        await until(() => U.S.path?.join('.') === '1.t');
        const tUp1 = U.S.path.join('.');
        tclick(atL('1.t.0', 1), {alt: true});
        await until(() => U.S.path?.join('.') === '1');
        out.tAlt = [tUp1, U.S.path.join('.')];
        // 選取框：其他兩列虛線、點到的實線（框數＝3）
        U.selectNode([1, 't', 0]);
        await until(() => TL._sel === '1.t.0');
        out.tSelI = TL._selI;
        // 表單改 id → 寫 templates.trow、每列跟著建
        const tid = doc.querySelector('#right input[placeholder^="程式用"]');
        tid.value = 'nm2';
        tid.dispatchEvent(new Event('change'));
        await until(async () => (await disk()).templates.trow.children[0].id === 'nm2');
        out.tField = [(await disk()).templates.trow.children[0].id, U.S.path.join('.')];
        // 跨界不能搬；樣板裡面可以搬
        const before = JSON.stringify(await disk());
        await U.moveNode([1, 't', 0], [0], 'before');
        await U.moveTo([0], [1, 't'], 0);
        out.tCross = JSON.stringify(await disk()) === before;
        await U.moveNode([1, 't', 1], [1, 't', 0], 'before');
        await until(async () => (await disk()).templates.trow.children[0].type === 'rect');
        out.tMove = [(await disk()).templates.trow.children.map(c => c.type).join(), U.S.path.join('.')];
        // 畫面上拖：插入線只在同一列的樣板裡；拖到面板節點上＝沒有放的地方
        await until(() => TL._cur?.all.get('1.t.1')?.length === 3);
        const [bx, by] = at('1.t.0', 1);
        out.tDrop = [TL._dropAt(bx, by, '1.t.1')?.to, TL._dropAt(...center('0'), '1.t.1')];
        // 樣板根：不能刪
        U.selectNode([1, 't']);
        win.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete'}));
        await sleep(200);
        out.tRootDel = !!(await disk()).templates.trow;
        // 沒有列＝狀態列提示
        TL._cur.all.delete('1.t.0');
        TL._pickFromTab([1, 't', 0]);
        await until(() => doc.getElementById('status').textContent.includes('沒有列'));
        out.tNoRows = doc.getElementById('status').textContent;
        // 左欄樣板列 ↗：打開用它的面板、選中樣板根
        for (const o of [...U.S.open]) U.closeDoc(o);
        doc.querySelector('#ldocs .tab[data-tab="template"]').click();
        const go = doc.querySelector('.docs .item[data-id="trow"] .goto');
        out.tGotoBtn = go?.textContent;
        go.click();
        await until(() => lab()._id === 'tp');
        out.tGoto = [U.S.sel.kind, U.S.sel.id, U.S.path.join('.'), U.S.open.map(o => o.id).join(), U.tab()];
        // 樣板改的算樣板自己的：tp 沒有草稿、trow 有；Ctrl+Z 在樣板子樹＝退樣板
        U.selectNode([1, 't', 0]);
        await U.edit(ui => {ui.templates.trow.children.find(c => c.type === 'text').id = 'nm3';});
        out.tOwn = [!!U.DOCS.get('templates.trow') && U.isDirty(U.DOCS.get('templates.trow')), !!U.DOCS.get('panels.tp') && U.isDirty(U.DOCS.get('panels.tp'))];
        win.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true}));
        out.tUndo = U.S.ui.templates.trow.children.find(c => c.type === 'text').id;
        // 元件樹摺疊：根沒箭頭、list 有、葉子空的
        U.selectNode([0]);
        const arrow = (p) => trow(p)?.querySelector('.farrow');
        out.fArrow = [!!trow('').querySelector('.farrow'), arrow('1').textContent, arrow('0').textContent, arrow('1.t').textContent];
        arrow('1').click();
        out.fFold = [!!trow('1.t'), trow('1').querySelector('.fcount')?.textContent, U.FOLD.has('panels.tp:1'), U.S.path.join('.'), JSON.parse(win.localStorage.getItem('tools.ui.fold')).includes('panels.tp:1')];
        // 藏起來的問題冒到摺起來那列
        U.S.issues.push({where: 'templates.trow', path: [0], level: 'error', msg: 'x'});
        U.selectNode([0]);
        const fm = trow('1').querySelector('.mark');
        out.fIssue = [fm?.classList.contains('warn'), fm?.title];
        U.S.issues.pop();
        // 選到藏住的節點＝祖先展開
        U.selectNode([1, 't', 1]);
        out.fReveal = [U.FOLD.has('panels.tp:1'), !!trow('1.t.1'), trow('1.t.1')?.classList.contains('sel')];
        // 摺祖先：選取不會又把它打開
        arrow('1').click();
        out.fStay = [U.FOLD.has('panels.tp:1'), !!trow('1.t')];
        // 搬移：key 跟著節點走
        await U.moveNode([1], [0], 'before');
        out.fMove = [U.FOLD.has('panels.tp:0'), U.FOLD.has('panels.tp:1'), trow('0').querySelector('.farrow').textContent];
        U.undoRedo(true, 'panels.tp');
        // 全展開／全摺疊（只動目前面板）
        U.FOLD.add('panels.other:3');
        U.foldAll(false);
        out.fAll = [[...U.FOLD].filter(k => k.startsWith('panels.tp:')).length, U.FOLD.has('panels.other:3')];
        U.foldAll(true);
        out.fAll.push([...U.FOLD].filter(k => k.startsWith('panels.tp:')).join());
        U.foldAll(false);
        U.FOLD.delete('panels.other:3');
        // 點選中的列＝摺疊（沒選中＝只選取、葉子不摺、peek 時只離開）
        U.selectNode([0]);
        trow('1').click();
        out.fRow = [U.S.path.join('.'), U.FOLD.has('panels.tp:1')];
        trow('1').click();
        out.fRow.push(U.FOLD.has('panels.tp:1'), U.S.path.join('.'), !!trow('1').classList.contains('sel'));
        trow('1').click();
        out.fRow.push(U.FOLD.has('panels.tp:1'));
        trow('1').dispatchEvent(new MouseEvent('click', {bubbles: true, altKey: true}));
        out.fRow.push(U.FOLD.has('panels.tp:1'));
        U.foldAll(false);
        U.selectNode([0]);
        trow('0').click();
        out.fRow.push([...U.FOLD].filter(k => k.startsWith('panels.tp:')).length);
        U.selectNode([1]);
        U.peek('text');
        trow('1').click();
        out.fRow.push(U.S.peek, U.FOLD.has('panels.tp:1'), U.S.path.join('.'));
        // ---------- 右欄 JSON（選中節點連子樹）----------
        U.setJsonMode(true);
        U.selectNode([1]);
        const ta = () => doc.querySelector('#right .je-ta');
        await until(() => ta());
        const setTa = (v) => {const e = ta(); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change'));};
        const rb = doc.getElementById('rbody'), rt = doc.getElementById('rtitle');
        const tb = ta().getBoundingClientRect(), bb = rb.getBoundingClientRect();
        out.jFill = [Math.abs(tb.bottom - bb.bottom) < 16, rb.scrollHeight <= rb.clientHeight + 1, tb.height > 100, rb.contains(rt), win.getComputedStyle(rt).fontSize, win.getComputedStyle(rt).backgroundColor];
        out.jShow = [win.localStorage.getItem('tools.ui.json'), doc.querySelector('#right .jsonbtn').textContent, ta().value.includes('"item": "trow"'), ta().value.includes('nm2')];
        const jN = U.undoOf('panels.tp').length;
        setTa('{"type": "list", "id": "ls2", "item": "trow", "orientation": "y"}');
        out.jApply = [U.S.ui.panels.tp.children[1].id, U.undoOf('panels.tp').length - jN, ta().value];
        U.undoRedo(true);
        out.jUndo = [U.S.ui.panels.tp.children[1].id, ta().value.includes('"ls"')];
        setTa('{"id": "x"}');
        out.jNoType = [U.S.ui.panels.tp.children[1].id, U.JDRAFT.get('panels.tp:1')?.msg, !!trow('1').querySelector('.jmark'), doc.querySelector('#right .warn')?.textContent];
        setTa('{"type": "list", ');
        U.selectNode([0]);
        U.selectNode([1]);
        out.jBad = [ta().value, !!trow('1').querySelector('.mark.warn'), U.S.ui.panels.tp.children[1].id];
        const dlg = doc.getElementById('dlgAsk');
        if (dlg.open) {dlg.close(); await sleep(50);}
        await U.edit(ui => {ui.panels.tp.children[0].text = '標2';});
        out.jOther = U.JDRAFT.has('panels.tp:1');
        let saving = U.save([U.DOCS.get('panels.tp')]);
        out.jSaveAsk = (await askBtn('')).includes('JSON 有錯還沒套用');
        await saving;
        out.jKept = U.JDRAFT.has('panels.tp:1');
        saving = U.save([U.DOCS.get('panels.tp')]);
        await askBtn('ok');
        await saving;
        await until(async () => 'tp' in (await rawDisk()).panels);
        out.jSaved = [U.JDRAFT.size, !!(await rawDisk()).panels.tp];
        setTa('{"type": "list", ');
        await U.edit(ui => {ui.panels.tp.children[1].orientation = 'x';});
        out.jPrune = [U.JDRAFT.size, doc.getElementById('status').textContent];
        // 樣板根：改的是 templates.trow
        U.selectNode([1, 't']);
        setTa(ta().value.replace('"名"', '"名2"'));
        out.jTpl = [U.S.ui.templates.trow.children.find(c => c.type === 'text')?.text, U.undoOf('templates.trow').length > 0];
        // 面板根：不用 type；換掉的子樹摺疊照路徑補回
        U.FOLD.add('panels.tp:1');
        U.selectNode([]);
        setTa(ta().value.replace('"orientation": "y"', '"orientation": "x"'));
        out.jRoot = [U.S.ui.panels.tp.orientation, U.FOLD.has('panels.tp:1')];
        U.FOLD.delete('panels.tp:1');
        // JSON 框摺疊（替身）
        const gms = () => [...doc.querySelectorAll('#right .je-gm')].map(m => ({m, l: +/calc\((\d+)/.exec(m.getAttribute('style'))[1], t: m.classList.contains('shut') ? '▸' : '▾'}));
        const lineMark = (re) => gms().find(g => re.test(ta().value.split('\n')[g.l]));
        const clickM = (g, alt) => g.m.dispatchEvent(new win.MouseEvent('click', {bubbles: true, altKey: !!alt}));
        const exec = (cmd, v) => {ta().focus(); doc.execCommand(cmd, false, v);};
        const selTa = (s, e) => {ta().focus(); ta().setSelectionRange(s, e ?? s);};
        const chg = () => ta().dispatchEvent(new Event('change'));
        await U.edit(ui => {ui.panels.tp.children.push({type: 'text', text: 'x'.repeat(100)});});
        U.selectNode([]);
        const nKids = U.S.ui.panels.tp.children.length;
        clickM(lineMark(/"children"/));
        const ph = () => /\[ … \d+ 行 \]/.exec(ta().value);
        out.jfFold = [!!ph(), lineMark(/"children"/)?.t, JSON.parse(win.localStorage.getItem('tools.json.fold') ?? '{}')['panels.tp:'] ?? null];
        // 摺著改別的地方：套用的是完整原文；重畫後摺疊還在
        const ori = ta().value.indexOf('"orientation": "x"') + 16;
        selTa(ori, ori + 1);
        exec('insertText', 'y');
        chg();
        await until(() => U.S.ui.panels.tp.orientation === 'y');
        out.jfApply = [U.S.ui.panels.tp.children.length === nKids, !!ph()];
        // 只動到替身的一部分＝不算、展開；Ctrl+Z＝摺回去
        selTa(ph().index + 3);
        ta().dispatchEvent(new win.KeyboardEvent('keydown', {key: 'a', bubbles: true, cancelable: true}));
        out.jfPartial = [!ph(), ta().value.includes('"children": [\n'), !ta().value.includes('a…')];
        exec('undo');
        out.jfUndo = !!ph();
        // 整段選取刪掉＝連藏的一起；復原＝救回
        const p0 = ph();
        selTa(p0.index, p0.index + p0[0].length);
        exec('delete');
        out.jfDel = [!ph(), doc.querySelector('#right .je-bad, #right .je-fix') && !doc.querySelector('#right .je > button.off')];
        exec('undo');
        out.jfDelUndo = !!ph();
        chg();
        out.jfSame = U.S.ui.panels.tp.children.length === nKids;
        // Alt＝連子孫：根摺成一行、再 Alt 展開全部
        const jfBefore = ta().value.replace(/\[ … \d+ 行 \]/, '');
        clickM(gms().find(g => g.l === 0), true);
        out.jfAll = [ta().value.split('\n').length, ta().value.startsWith('{ … ')];
        clickM(gms().find(g => g.l === 0), true);
        out.jfAllOpen = [!ph(), !ta().value.includes('…'), ta().value.length > jfBefore.length];
        // 錯誤藏在摺疊裡：替身標紅；按修正＝先展開再修
        const kid = ta().value.indexOf('"children": [') + 14;
        selTa(kid);
        exec('insertText', '@');
        clickM(lineMark(/"children"/));
        out.jfErr = [!!ph(), !!doc.querySelector('#right .je-hl .je-fold.je-err'), doc.querySelector('#right .je > button').textContent];
        doc.querySelector('#right .je > button').dispatchEvent(new win.MouseEvent('click', {bubbles: true}));
        out.jfFix = [!ph(), !ta().value.includes('@'), doc.querySelector('#right .je > button').classList.contains('off')];
        chg();
        win.localStorage.removeItem('tools.json.fold');
        await U.edit(ui => {ui.panels.tp.children.pop();});
        U.setJsonMode(false);
        out.jOff = [win.localStorage.getItem('tools.ui.json'), !!doc.querySelector('#right table'), !ta(), rb.classList.contains('json'), win.getComputedStyle(rb).overflowY];
        // 樣板改名：用它的面板有草稿＝擋
        await U.edit(ui => {ui.panels.tp.children[0].text = '改';});
        await U.renameDoc('template', 'trow');
        out.tRename = (win.__warns ?? []).splice(0).join();
        await U.dropDoc('panel', 'tp');
        await U.dropDoc('template', 'trow');
        } catch (e) {return {ERR: e.stack};}
        out.warns = window.__warns ?? win.__warns ?? [];
        return out;
    }, UI_JSON, LOCAL, UI_SRC, ROLE);

    if (r.ERR) throw new Error(r.ERR);
    t.eq('清單照 ui.json 的面板＋樣板（兩個 tag 加起來）', r.list, PANEL_IDS);
    t.eq('tag 預設面板、反白、數字、＋新增面板', JSON.stringify(r.tab0), JSON.stringify(['panel', true, String(Object.keys(JSON.parse(UI_JSON).panels).length), '新增面板']));
    t.eq('點樣板 tag：只列樣板、＋新增樣板、記住、不開預覽', JSON.stringify(r.tab1), '["template","template",true,true,0]');
    t.eq('ui.json 沒有問題', r.noIssue, 0);
    t.eq('一進來全部關著', JSON.stringify(r.start), '[0,0,"選一個面板或樣板",0]');
    t.check('節點樹列出所有節點', r.tree > 20, `${r.tree} 列`);
    const EQUIPS = (UI_JSON.match(/"type":\s*"equip"/g) ?? []).length;
    t.eq('預覽照 ui.json 建出背包空殼', JSON.stringify(r.built.slice(0, 1).concat(r.built[2])), `["LabFrame",${EQUIPS}]`);
    t.check('節點都對到物件', r.built[1] === r.tree, `物件 ${r.built[1]}，節點 ${r.tree}`);
    t.check('點節點 → 預覽畫選取框、右欄表單', r.selBox && r.form);
    t.eq('改了＝草稿：不寫檔、左欄 ● 儲存 取消、預覽用草稿', JSON.stringify(r.draft), '[false,true,true,true,false,"eqbox"]');
    t.eq('Ctrl+S 存目前的', r.idSaved, 'eqbox');
    t.eq('存完：● 儲存 取消 都收起來', JSON.stringify(r.savedMarks), '[false,false,false,false]');
    t.check('短節點排成一行', r.compact);
    t.eq('存完 undo 還在：退一步＝又未存', JSON.stringify(r.undoAfterSave), '[true,true]');
    t.eq('redo 回到存的樣子＝不算未存', r.redoClean, false);
    t.eq('取消：問、放棄＝回硬碟、undo 清掉', JSON.stringify(r.cancel), '[true,"eqbox",0]');
    t.eq('新增面板＝草稿、還沒寫檔', JSON.stringify(r.newDraft), '[true,false]');
    t.check('取消新的面板＝問（還沒存過）、不見', r.newCancel);
    t.eq('硬碟那筆在別處改過：⚠、草稿留著', JSON.stringify(r.stale), '[true,"mine"]');
    t.check('儲存時問覆蓋', r.overwrite);
    t.eq('新增節點預覽跟著建', r.added, '嗨');
    t.eq('搬到最前面', r.moved, 'hello');
    t.eq('搬完選到新位置', r.movedSel, '0');
    t.eq('list 照樣板填 3 列空殼', r.listRows, 3);
    t.eq('樣板有人用就沒警告', r.issues1.includes('沒有 list 用'), false);
    t.eq('undo 各自一疊：退 inv 的 list，樣板留著', JSON.stringify(r.undo1), '[false,true]');
    t.eq('undo 兩次：搬移退回（hello 回最後）', r.undo2, 4);
    t.eq('redo：搬移回來', r.redo, 'hello');
    t.check('Del 刪除節點', r.deleted);
    t.eq('cat 按鈕顯示存檔值', r.catBtn, 'HELMET ▾');
    t.check('cat 清單：只有單一類別、中文在前', r.catRows.startsWith('武器 WEAPON|頭盔 HELMET') && !r.catRows.includes('ARMOR') && !r.catRows.includes('ALL'), r.catRows);
    t.eq('勾選照 GM.CAT 順序用 | 接', r.catSet, 'BOOTS|RING');
    t.eq('同一次打開＝一步 undo', r.catSteps, 1);
    t.eq('undo 一次回原值', r.catUndo, 'HELMET');
    t.eq('全不勾＝刪欄位、按鈕 ⚠、檢查警告', JSON.stringify(r.catNone), '[null,"（未設定） ⚠ ▾",true]');
    t.eq('undo 回來', r.catBack, 'HELMET');
    t.eq('畫面點選最深的節點', r.pick, '1.0.0.1');
    t.eq('Alt＋點選上一層', r.alt, '1.0.0');
    t.eq('hover 畫藍框＋標籤', JSON.stringify(r.hover), '["3",true,"storage #bag"]');
    t.eq('拖曳：插入線在左欄最後', JSON.stringify(r.dropAt), '["1.0.0",3]');
    t.eq('拖曳放下寫檔', r.dragged, 'CHESTPLATE,BOOTS,HELMET');
    t.eq('拖完選到新位置', r.dragSel, '1.0.0.2');
    t.eq('右下角把手', r.resizing, 'rb');
    t.eq('拉把手改 width／height', JSON.stringify(r.resized), '[100,90]');
    t.eq('預設符合＋倍率顯示', JSON.stringify(r.fit0), '[true,true,true]');
    t.eq('1:1 以畫面中心', JSON.stringify(r.z1), '[1,false,512,384,"100%"]');
    t.eq('滾輪縮放：游標下的點不動', JSON.stringify(r.wheel), '[3,true]');
    t.eq('中鍵平移、不改選取', JSON.stringify(r.pan), '[30,-30,null,true]');
    t.eq('把手命中照螢幕 px（×3 時 6px 內）', JSON.stringify(r.handle), '["rb",null]');
    t.eq('符合：塞滿、置中', JSON.stringify(r.fit1), '[true,true,512,384]');
    t.check('畫面右鍵開分頁的選單', r.menu[0] === '3' && r.menu[1]);
    t.check('雙擊 lab 文字：問改 local.json', r.dblMsg);
    t.eq('改字掛在 inv 的草稿、還沒寫 local.json', JSON.stringify(r.localDraft), '["背包","bag"]');
    t.eq('別的面板改同一個 key＝擋', JSON.stringify(r.localBlock), '[false,true]');
    t.eq('存 inv 連 local.json 一起寫', r.localSaved, '包包');
    t.eq('預覽跟著變', r.preview, '包包');
    t.eq('undo 也退 local.json', r.localUndo, '背包');
    t.eq('語言清單：原文、qps、lang/*.json', r.langs, 'zh-TW,qps,en');
    t.eq('qps 偽語系', r.qps, '【背包背包】');
    t.eq('換回原文', r.zh, '背包');
    t.eq('帶入角色預設第一個玩家', r.ownerDefault, 'wick');
    t.eq('帶入角色：真的 UiInv、owner 是木偶', JSON.stringify(r.real), '["UiInv","wick",true]');
    t.eq('show() 建了背包格子', r.slots, 20);
    t.check('真的面板也對到節點', r.realIdx > 20, `${r.realIdx}`);
    t.eq('遮罩沒寫：沒勾、alpha 反灰', JSON.stringify(r.coverOff), '[false,true]');
    t.eq('遮罩只寫跟預設不同的', JSON.stringify(r.coverSet), '{"alpha":0.5,"touchClose":false}');
    t.eq('alpha 連改併一步 undo', r.coverSteps, 2);
    t.eq('預覽畫遮罩、點不到', JSON.stringify(r.coverLab), '[0.5,false]');
    t.eq('全回預設＝true、取消勾＝刪欄位', r.coverGone, false);
    t.eq('Ctrl＋點關著的列＝加開＋目前、在最上面', JSON.stringify(r.multi), '["inv,p2","p2","open","sel","面板","p2"]');
    t.eq('Ctrl＋點開著的列＝切成目前、拉到最上面、不重建', JSON.stringify(r.sw), '["inv","sel","open","inv",2,"UiInv"]');
    t.eq('預覽點到別的面板＝切過去並選中', JSON.stringify(r.pickOther), '["p2","0","sel","open"]');
    t.eq('Ctrl＋點目前的列＝不動', JSON.stringify(r.ctrlCur), '["inv,p2","p2","sel"]');
    t.eq('改檔：開著的保持開著', JSON.stringify(r.keep), '["inv,p2","p2"]');
    t.eq('點目前的列＝關掉、最後打開的接手', JSON.stringify(r.closeCur), '["inv","inv","","inv","sel",""]');
    t.eq('undo：那個面板自動打開並設為目前', JSON.stringify(r.undoOpen), '["inv,p2","p2",2000]');
    t.eq('點開著不是目前的列＝關掉、目前不變', JSON.stringify(r.closeOther), '["p2","p2","p2",""]');
    t.eq('點關著的列＝其他關掉、只留它', JSON.stringify(r.only), '["inv","inv",""]');
    t.eq('刪除目前的＝從開著的拿掉、最後打開的接手', JSON.stringify(r.delOpen), '["inv","inv"]');
    t.eq('取消勾選回空殼', r.back, 'LabFrame');
    t.eq('tag ◦＝另一種還開著不是目前的、手動切不動預覽', JSON.stringify(r.tabOpen), '[true,2,"p2",false]');
    t.eq('目前的換種類＝tag 跟；手動切走不拉回、面板 tag ●、改完 undo 乾淨', JSON.stringify(r.tabFollow), '["template","panel","template",true,false,false]');
    t.eq('翻譯分頁 ↗ 跳過來選到', r.goto, 'template.row9');
    t.eq('樣板獨佔：其他都關', JSON.stringify(r.tplOnly), '["row9",1]');
    t.eq('開面板＝樣板關掉', r.tplGone, 'inv');
    t.eq('預覽樣板', JSON.stringify(r.tpl), '[40,30]');
    t.eq('樣板：list 底下長出樣板子樹（淡紫、⧉）', JSON.stringify(r.tTree), '[true,true,true,true,"⧉ 樣板 trow",false]');
    t.eq('樣板：3 列都對到同一個節點、標籤 ⧉', JSON.stringify(r.tIdx), '[3,true,"⧉ trow panel"]');
    t.eq('樣板：點第 3 列選到樣板節點、記列、表單標樣板', JSON.stringify(r.tPick), '["1.t.0",1,true,true]');
    t.eq('樣板：Alt 往上跨過界線（樣板根→list）', JSON.stringify(r.tAlt), '["1.t","1"]');
    t.eq('樣板：分頁選的框第一列', r.tSelI, 0);
    t.eq('樣板：表單改的是 templates', JSON.stringify(r.tField), '["nm2","1.t.0"]');
    t.check('樣板：面板↔樣板不能搬', r.tCross);
    t.eq('樣板：樣板裡面可以搬', JSON.stringify(r.tMove), '["rect,text","1.t.0"]');
    t.eq('樣板：畫面拖曳只在樣板裡', JSON.stringify(r.tDrop), '["1.t",null]');
    t.check('樣板：樣板根不能刪', r.tRootDel);
    t.check('樣板：沒有列＝狀態列提示', r.tNoRows.includes('沒有列'), r.tNoRows);
    t.eq('樣板：左欄 ↗', r.tGotoBtn, '↗');
    t.eq('樣板：↗ 打開用它的面板、選中樣板根', JSON.stringify(r.tGoto), '["panel","tp","1.t","tp","panel"]');
    t.eq('面板裡就地編樣板：tag 不動', r.tPickTab, 'panel');
    t.eq('樣板：面板裡改樣板＝樣板自己的草稿', JSON.stringify(r.tOwn), '[true,false]');
    t.eq('樣板：Ctrl+Z 在樣板子樹＝退樣板', r.tUndo, 'nm2');
    t.eq('摺疊：根沒箭頭、list ▾、葉子空', JSON.stringify(r.fArrow), '[false,"▾","",""]');
    t.eq('摺疊：點箭頭＝摺起來、(n)、不選取、記 localStorage', JSON.stringify(r.fFold), '[false,"(3)",true,"0",true]');
    t.eq('摺疊：藏起來的錯誤冒上來', JSON.stringify(r.fIssue), '[true,"裡面有 1 個問題"]');
    t.eq('摺疊：選到藏住的＝祖先展開', JSON.stringify(r.fReveal), '[false,true,true]');
    t.eq('摺疊：摺選取的祖先不會被打開', JSON.stringify(r.fStay), '[true,false]');
    t.eq('摺疊：搬移 key 跟著走', JSON.stringify(r.fMove), '[true,false,"▸"]');
    t.eq('摺疊：全展開／全摺疊只動目前面板', JSON.stringify(r.fAll), '[0,true,"panels.tp:1"]');
    t.eq('摺疊：點選中的列＝切換（沒選中只選、Alt、葉子、peek）', JSON.stringify(r.fRow), '["1",false,true,"1",true,false,true,0,null,false,"1"]');
    t.eq('JSON：記 localStorage、子樹含 list、樣板不展開', JSON.stringify(r.jShow), '["1","表單",true,false]');
    t.eq('JSON：套用＝一步 undo、照 fmt 排一行', JSON.stringify(r.jApply), '["ls2",1,"{\\"type\\": \\"list\\", \\"id\\": \\"ls2\\", \\"item\\": \\"trow\\", \\"orientation\\": \\"y\\"}"]');
    t.eq('JSON：undo 退回、框跟著變', JSON.stringify(r.jUndo), '["ls",true]');
    t.eq('JSON：缺 type＝擋、留草稿、樹標 ⚠', JSON.stringify(r.jNoType), '["ls","缺 type",true,"⚠ JSON 有錯還沒套用：缺 type"]');
    t.eq('JSON：語法錯換節點回來原文還在、樹標 ⚠、不套用', JSON.stringify(r.jBad), '["{\\"type\\": \\"list\\", ",true,"ls"]');
    t.check('JSON：改別的節點草稿還在', r.jOther);
    t.check('JSON：存檔前問、取消＝草稿留著', r.jSaveAsk && r.jKept);
    t.eq('JSON：丟掉繼續存', JSON.stringify(r.jSaved), '[0,true]');
    t.check('JSON：節點被改了＝丟草稿＋提示', r.jPrune[0] === 0 && r.jPrune[1].includes('丟掉 1 個'), JSON.stringify(r.jPrune));
    t.eq('JSON：樣板根改 templates', JSON.stringify(r.jTpl), '["名2",true]');
    t.eq('JSON：面板根不用 type、摺疊保留', JSON.stringify(r.jRoot), '["x",true]');
    t.eq('JSON 摺疊：點 ▾＝替身、▸、記 localStorage', JSON.stringify(r.jfFold), '[true,"▸",["[\\"children\\"]"]]');
    t.eq('JSON 摺疊：摺著套用＝完整原文、重畫還摺著', JSON.stringify(r.jfApply), '[true,true]');
    t.eq('JSON 摺疊：動到替身一部分＝不算、展開', JSON.stringify(r.jfPartial), '[true,true,true]');
    t.check('JSON 摺疊：Ctrl+Z 摺回去', r.jfUndo);
    t.eq('JSON 摺疊：整段刪＝連藏的一起、出錯', JSON.stringify(r.jfDel), '[true,true]');
    t.check('JSON 摺疊：刪掉再復原＝救回、套用不變', r.jfDelUndo && r.jfSame);
    t.eq('JSON 摺疊：Alt 點根＝一行', JSON.stringify(r.jfAll), '[1,true]');
    t.eq('JSON 摺疊：Alt 展開＝全部', JSON.stringify(r.jfAllOpen), '[true,true,true]');
    t.eq('JSON 摺疊：錯誤在摺疊裡＝替身標紅', JSON.stringify(r.jfErr), '[true,true,"修正"]');
    t.eq('JSON 摺疊：修正＝先展開再修', JSON.stringify(r.jfFix), '[true,true,true]');
    t.eq('右欄 title 黃底 16px、不在捲動區；JSON 框撐滿內容區、內容區不捲', JSON.stringify(r.jFill), '[true,true,true,false,"16px","rgb(201, 162, 39)"]');
    t.eq('JSON：切回表單、內容區自己捲', JSON.stringify(r.jOff), '["0",true,true,false,"auto"]');
    t.check('樣板改名：用它的面板有草稿＝擋', r.tRename.includes('tp 有沒存的修改'), r.tRename);
    t.eq('沒有警告', JSON.stringify(r.warns), '[]');

    // 剛切進分頁（iframe 沒 focus）：按下觸發 focus 重讀，檔案沒變就不能重畫左欄，否則按下／放開之間列被換掉、click 不見
    const pos = await t.page.evaluate(() => {
        const f = window.__tools.S.frames.ui, w = f.contentWindow, U = w.__ui;
        for (const o of [...U.S.open]) U.closeDoc(o);        w.blur(); window.focus();
        const a = f.getBoundingClientRect(), b = w.document.querySelector('.docs .item[data-id="inv"]').getBoundingClientRect();
        return {x: a.left + b.left + b.width / 2, y: a.top + b.top + b.height / 2};
    });
    await t.page.mouse.move(pos.x, pos.y);
    await t.page.mouse.down();
    await new Promise(res => setTimeout(res, 300));
    await t.page.mouse.up();
    await new Promise(res => setTimeout(res, 300));
    t.eq('沒 focus 時點一下就打開', await t.page.evaluate(() => window.__tools.S.frames.ui.contentWindow.__ui.S.open.map(o => o.id).join()), 'inv');

    // 元件庫：起手值都過檢查（list 只差 item）
    {
        const {SCHEMA, GROUPS, newNode} = await import('../../src/data/uischema.js');
        const {checkUi} = await import('../../src/data/uicheck.js');
        const all = Object.keys(SCHEMA);
        t.eq('元件庫分組剛好每種一次', GROUPS.flatMap(g => g[1]).sort().join(), [...all].sort().join());
        t.check('每種都有說明', all.every(k => SCHEMA[k].des), all.filter(k => !SCHEMA[k].des).join());
        const iss = checkUi({panels: {x: {children: all.map(newNode)}}, templates: {}}, {local: JSON.parse(LOCAL)});
        t.eq('起手值過檢查（list 只差 item）', iss.filter(x => x.path.length).map(x => x.msg).join('|'), 'list 沒寫 item（樣板）');
        t.check('newNode 是複本', newNode('panel').children !== newNode('panel').children && newNode('panel').children !== SCHEMA.panel.init.children);
    }
    const lib = await t.page.evaluate(async () => {
        const w = window.__tools.S.frames.ui.contentWindow, doc = w.document, U = w.__ui, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f, n = 200) => {for (let i = 0; i < n && !await f(); i++) await sleep(25); return f();};
        const L = () => doc.getElementById('game').contentWindow.__ul;
        const tabBtn = (k) => doc.querySelector(`#ldocs .tab[data-tab="${k}"]`);
        const item = (t) => doc.querySelector(`.docs .item.lib[data-type="${t}"]`);
        const kids = () => U.S.ui.panels.lb.children[0].children.map(c => c.type).join();
        const st = () => doc.getElementById('status').textContent;
        try {
        await U.edit(ui => {
            ui.templates.lbrow = {type: 'panel', orientation: 'x', children: [{type: 'text', id: 'c', text: 'C'}]};
            ui.panels.lb = {anchor: 'center-center', orientation: 'y', children: [
                {type: 'panel', id: 'box', orientation: 'x', children: [{type: 'text', id: 'a', text: 'A'}, {type: 'text', id: 'b', text: 'B'}]},
                {type: 'list', id: 'ls', item: 'lbrow', orientation: 'y'}]};
        });
        U.select({kind: 'panel', id: 'lb'});
        await until(() => L()._id === 'lb' && L()._cur.all.get('1.t.0')?.length === 3);
        // 元件 tag：三組、每種一列＋說明、沒有＋、記 tools.ui.tab
        tabBtn('lib').click();
        out.tab = [U.tab(), w.localStorage.getItem('tools.ui.tab'), [...doc.querySelectorAll('.docs .libgrp')].map(e => e.dataset.grp).join(),
                   doc.querySelectorAll('.docs .item.lib').length, item('text').querySelector('.des').textContent,
                   [...doc.querySelectorAll('#ldocs .sec > button')].some(b => b.textContent === '＋'), item('panel').draggable];
        // 分組摺疊、記住
        doc.querySelector('.docs .libgrp[data-grp="遊戲"]').click();
        out.fold = [doc.querySelectorAll('.docs .item.lib').length, w.localStorage.getItem('tools.ui.libFold')];
        doc.querySelector('.docs .libgrp[data-grp="遊戲"]').click();
        // 目前的換人、換種類：元件 tag 不被拉走
        U.select({kind: 'template', id: 'lbrow'});
        await until(() => L()._id === 'lbrow');
        out.stay = [U.tab()];
        U.select({kind: 'panel', id: 'lb'});
        await until(() => L()._id === 'lb' && L()._cur.all.get('1.t.0')?.length === 3);
        out.stay.push(U.tab());
        // 點一下＝元件預覽：中欄只畫它（假樣板、置中、選根）、右欄試玩表單、樹不標選取、不改資料
        U.selectNode([0, 0]);
        const before = JSON.stringify(U.S.ui);
        item('button').click();
        await until(() => L()._peek && L()._kind === 'template' && L()._nodes.get('')?.type === 'button');
        const fb = L()._frame.getBounds();
        out.peek = [U.S.peek, item('button').classList.contains('sel'), !!doc.querySelector('#tree .item.sel'), doc.getElementById('rtitle').textContent.startsWith('元件 button'),
                    Math.abs(fb.centerX - 512) < 2 && Math.abs(fb.centerY - 384) < 2, L()._sel, JSON.stringify(U.S.ui) === before, doc.getElementById('chkOwner').disabled,
                    !!doc.querySelector('#rbody input[list="dlLocal"]'), [...doc.querySelectorAll('#rbody td.k')].some(td => td.textContent === 'align')];
        // 改試玩值＝重畫、不進草稿；拉把手／雙擊也寫試玩值
        const txt = [...doc.querySelectorAll('#rbody > table > tr')].find(r => r.querySelector('td.k')?.textContent === 'text').querySelector('input');
        txt.value = '試玩';
        txt.dispatchEvent(new w.Event('change'));
        await until(() => L()._nodes.get('')?.text === '試玩');
        L()._send({ul: 'size', path: [], size: {width: 77}});
        await until(() => U.TRY.button?.width === 77 && L()._nodes.get('')?.width === 77);
        out.trySet = [U.TRY.button?.text, U.TRY.button?.width, JSON.stringify(U.S.ui) === before];
        // 預覽中不能放元件、再點同一個＝離開（開著的面板、選取照原樣）
        out.peekDrop = [L()._libOver(fb.centerX, fb.centerY)];
        await until(() => st().includes('元件預覽中不能放'));
        L()._libLeave();
        item('button').click();
        await until(() => !L()._peek && L()._id === 'lb');
        out.peekOff = [U.S.peek, U.S.path.join('.'), L()._sel, !!doc.querySelector('#tree .item.sel')];
        // Esc 離開；點節點樹的列＝離開＋選中
        item('rect').click();
        await until(() => L()._peek && L()._nodes.get('')?.type === 'rect');
        doc.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        await until(() => !L()._peek);
        out.peekEsc = [U.S.peek, L()._id];
        item('rect').click();
        await until(() => L()._peek);
        doc.querySelector('#tree .item[data-path="0"]').click();
        await until(() => !L()._peek && L()._sel === '0');
        out.peekTree = [U.S.peek, U.S.path.join('.')];
        // list 選了樣板＝填 3 列
        item('list').click();
        await until(() => L()._peek && L()._nodes.get('')?.type === 'list');
        const isel = [...doc.querySelectorAll('#rbody > table > tr')].find(r => r.querySelector('td.k')?.textContent === 'item').querySelector('select');
        isel.value = 'lbrow';
        isel.dispatchEvent(new w.Event('change'));
        await until(() => L()._cur?.all.get('t.0')?.length === 3);
        out.peekList = [L()._cur?.all.get('t.0')?.length];
        delete U.TRY.list;
        U.peek(null);
        await until(() => !L()._peek);
        // 插入用試玩值；重設回起手值
        await U.addNew('button', [0, 0], 'after');
        out.clickLeaf = [kids(), JSON.stringify(U.S.ui.panels.lb.children[0].children[1]), U.S.path.join('.')];
        item('button').click();
        await until(() => L()._peek);
        doc.getElementById('btnPeekReset').click();
        await until(() => L()._nodes.get('')?.text === '按鈕');
        out.reset = [U.TRY.button, doc.getElementById('btnPeekReset').disabled];
        U.peek(null);
        await until(() => !L()._peek);
        U.TRY.button = undefined; delete U.TRY.button;
        U.selectNode([0]);
        await U.addNew('rect', [0], 'into');
        out.clickBox = [kids(), U.S.path.join('.')];
        // 拖進節點樹：上 1/4＝插前面、中間＝放進容器
        const drag = (t, row, fy) => {
            const dt = new w.DataTransfer(), r = row.getBoundingClientRect(), y = r.top + r.height * fy;
            item(t).dispatchEvent(new w.DragEvent('dragstart', {bubbles: true, dataTransfer: dt}));
            row.dispatchEvent(new w.DragEvent('dragover', {bubbles: true, cancelable: true, dataTransfer: dt, clientY: y}));
            const cls = [...row.classList].find(c => c.startsWith('drop-'));
            row.dispatchEvent(new w.DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt, clientY: y}));
            item(t)?.dispatchEvent(new w.DragEvent('dragend', {bubbles: true, dataTransfer: dt}));
            return [dt.getData('application/x-uinode'), cls];
        };
        const trow = (p) => doc.querySelector(`#tree .item[data-path="${p}"]`);
        out.treeBefore = drag('spacer', trow('0.0'), 0.1);
        await until(() => U.S.ui.panels.lb.children[0].children.length === 5);
        out.treeBefore.push(kids(), U.S.path.join('.'));
        out.treeInto = drag('panel', trow('0'), 0.5);
        await until(() => U.S.ui.panels.lb.children[0].children.length === 6);
        out.treeInto.push(kids(), U.S.path.join('.'));
        // 拖進預覽：插入線同搬移（b 的左半＝插在 b 前面）
        await until(() => L()._objs.get('0.5') && L()._objs.get('0.3'));
        const bb = L()._objs.get('0.3').getBounds();
        const at = L()._libOver(bb.left + 1, bb.centerY);
        out.prevOver = [at?.to, at?.index, L()._lib?.at === at];
        out.prevDrop = L()._libDrop('progress', bb.left + 1, bb.centerY);
        await until(() => U.S.ui.panels.lb.children[0].children.length === 7);
        out.prevDrop = [out.prevDrop, kids(), U.S.path.join('.'), L()._lib];
        // 樣板列上＝插進樣板
        await until(() => L()._cur?.all.get('1.t.0')?.length === 3);
        const cb = L()._cur.all.get('1.t.0')[1].getBounds();
        L()._libDrop('text', cb.right - 1, cb.centerY);
        await until(() => U.S.ui.templates.lbrow.children.length === 2);
        out.prevTpl = [U.S.ui.templates.lbrow.children.map(c => c.type + (c.text ?? '')).join(), U.S.path.join('.'), U.isDirty(U.DOCS.get('templates.lbrow'))];
        // 空白處不能放＋提示；沒開面板＝提示
        out.blank = [L()._libOver(-5000, -5000)];
        await until(() => st().includes('不能放'));
        out.blank.push(st());
        L()._libLeave();
        // 右鍵「新增節點…」：分組下拉、起手值
        U.selectNode([0, 0]);
        trow('0.0').dispatchEvent(new w.MouseEvent('contextmenu', {bubbles: true, cancelable: true, clientX: 50, clientY: 50}));
        [...doc.querySelectorAll('.ctxmenu button')].find(b => b.textContent.startsWith('新增節點'))?.click();
        const dlg = doc.getElementById('dlgAsk');
        await until(() => dlg.open);
        const sel = dlg.querySelector('select');
        out.dlg = [...sel.querySelectorAll('optgroup')].map(g => g.label).join();
        sel.value = 'top';
        dlg.querySelector('.buttons button[value="ok"]').click();
        await until(() => U.S.ui.panels.lb.children[0].children.length === 8);
        out.dlg = [out.dlg, JSON.stringify(U.S.ui.panels.lb.children[0].children[1])];
        await U.edit(ui => {
            ui.panels.lb.children = [{type:'overlap', width:280, height:180, children:[
                {type:'rect', width:300, height:32, offsetX:-10, offsetY:12},
                {type:'button', id:'action', text:'製作', width:110, height:42, offsetX:16, offsetY:12},
                {type:'text', text:'一些需要自動換行並且縮小字級的說明文字', width:96, height:46, offsetX:145, offsetY:12},
            ]}];
        });
        await until(() => L()._nodes.get('0')?.type === 'overlap');
        const box = L()._bounds('0'), btn = L()._objs.get('0.1'), text = L()._objs.get('0.2');
        const bounds = () => {
            const b = btn.getBounds();
            return [b.left - box.left, b.top - box.top, b.width, b.height].map(Math.round);
        };
        out.overlap = [box.width, box.height, ...bounds(), L()._hit(box.left + 20, box.top + 20)];
        const fits = t => t.canvasText.linesHeight <= t.height && t.canvasText.linesWidth <= t.width;
        const font = () => parseFloat(btn._text.style.fontSize);
        const initial = font();
        btn.setText('Craft every available recipe in this workshop');
        L()._frame.layout();
        out.fit = [fits(text), fits(btn._text), font() < initial, ...bounds()];
        btn.setText('製作');
        out.fit.push(font() === initial);
        L()._libDrop('rect', box.left + 42, box.top + 95);
        await until(() => L()._nodes.get('0.3')?.offsetX === 42);
        const added = L()._bounds('0.3');
        out.placed = [added.left - box.left, added.top - box.top];
        L()._press = {path:'0.3', x0:added.left + 7, y0:added.top + 8};
        L()._move({worldX:added.left + 28, worldY:added.top + 12, event:{}});
        L()._up();
        await until(() => L()._nodes.get('0.3')?.offsetX === 63);
        out.placed.push(L()._nodes.get('0.3').offsetX, L()._nodes.get('0.3').offsetY);
        for (const o of [...U.S.open]) U.closeDoc(o);
        await until(() => !L()._cur);
        out.none = [await U.addNew('text', [], 'into'), st()];
        L()._lib = null;
        doc.getElementById('status').textContent = '';
        out.none.push(L()._libOver(10, 10));
        await until(() => st());
        out.none.push(st());
        L()._libLeave();
        } catch (e) {return {ERR: e.stack};}
        U.DOCS.delete('panels.lb');
        U.DOCS.delete('templates.lbrow');
        doc.querySelector('#ldocs .tab[data-tab="panel"]').click();
        await U.reload(true);
        U.select({kind: 'panel', id: 'inv'});
        out.warns = (w.__warns ?? []).splice(0);
        return out;
    });
    if (lib.ERR) throw new Error(lib.ERR);
    t.eq('元件 tag：記住、三組、每種一列＋說明、沒有＋、可拖', JSON.stringify(lib.tab), JSON.stringify(['lib', 'lib', '版面,基本,遊戲', 21, '文字（BBCode）', false, true]));
    t.eq('元件庫分組摺疊、記住', JSON.stringify(lib.fold), '[15,"[\\"遊戲\\"]"]');
    t.eq('overlap 外框固定、重疊時選到上層按鈕', JSON.stringify(lib.overlap), '[280,180,16,12,110,42,"0.1"]');
    t.eq('長文與動態按鈕縮字、短文恢復字級，按鈕位置尺寸固定', JSON.stringify(lib.fit), '[true,true,true,16,12,110,42,true]');
    t.eq('overlap 放入零件和拖曳保留抓取位置', JSON.stringify(lib.placed), '[42,95,63,99]');
    t.eq('元件 tag 不被目前的換種類拉走', JSON.stringify(lib.stay), '["lib","lib"]');
    t.eq('點一下＝元件預覽：選中列、樹不標、右欄元件、置中、選根、資料不動、帶入角色反灰、lab 自動完成、沒有排法', JSON.stringify(lib.peek), '["button",true,false,true,true,"",true,true,true,false]');
    t.eq('試玩值：表單／把手寫進去、不進草稿', JSON.stringify(lib.trySet), '["試玩",77,true]');
    t.check('預覽中不能放元件', lib.peekDrop[0] === null, JSON.stringify(lib.peekDrop));
    t.eq('再點同一個＝離開、選取照原樣', JSON.stringify(lib.peekOff), '[null,"0.0","0.0",true]');
    t.eq('Esc 離開', JSON.stringify(lib.peekEsc), '[null,"lb"]');
    t.eq('點節點樹＝離開＋選中', JSON.stringify(lib.peekTree), '[null,"0"]');
    t.eq('list 選了樣板＝填 3 列', JSON.stringify(lib.peekList), '[3]');
    t.eq('插入用試玩值', JSON.stringify(lib.clickLeaf), '["text,button,text","{\\"type\\":\\"button\\",\\"text\\":\\"試玩\\",\\"width\\":77}","0.1"]');
    t.eq('重設＝回起手值、鈕反灰', JSON.stringify(lib.reset), '[null,true]');
    t.eq('放進容器最後', JSON.stringify(lib.clickBox), '["text,button,text,rect","0.3"]');
    t.eq('拖進節點樹上 1/4＝插前面', JSON.stringify(lib.treeBefore), '["spacer","drop-before","spacer,text,button,text,rect","0.0"]');
    t.eq('拖進節點樹中間＝放進容器', JSON.stringify(lib.treeInto), '["panel","drop-into","spacer,text,button,text,rect,panel","0.5"]');
    t.eq('拖進預覽：插入線同搬移', JSON.stringify(lib.prevOver), '["0",3,true]');
    t.eq('預覽放下＝插在那裡、選中、清掉插入線', JSON.stringify(lib.prevDrop), '[true,"spacer,text,button,progress,text,rect,panel","0.3",null]');
    t.eq('樣板列上＝插進樣板的草稿', JSON.stringify(lib.prevTpl), '["textC,text文字","1.t.1",true]');
    t.check('空白處不能放＋提示', lib.blank[0] === null && lib.blank[1].includes('不能放'), JSON.stringify(lib.blank));
    t.eq('右鍵新增：分組下拉、起手值', JSON.stringify(lib.dlg), '["版面,基本,遊戲","{\\"type\\":\\"top\\",\\"text\\":\\"標題\\"}"]');
    t.check('沒開面板：點／拖都提示先打開', lib.none[0] === false && lib.none[1].includes('先打開') && lib.none[2] === null && lib.none[3].includes('先打開'), JSON.stringify(lib.none));
    t.eq('元件庫沒有警告', JSON.stringify(lib.warns), '[]');

    // space 表單：底＋每個 key 一格、空格灰字＝底／預設、存最精簡、同格連改一步 undo、不認得的 key ⚠＋✕
    const sp = await t.page.evaluate(async () => {
        const w = window.__tools.S.frames.ui.contentWindow, doc = w.document, U = w.__ui;
        const until = async (f) => {for (let i = 0; i < 100; i++) {if (await f()) return true; await new Promise(r => setTimeout(r, 50));} return false;};
        const out = {};
        try {
        U.edit(ui => {ui.panels.sp = {space: 'FRAME', children: [{type: 'tabs', tabs: [{text: 'a', name: 'a'}], page: 'sizer', tabSpace: {gap: 4, itme: 1}}]};});
        U.select({kind: 'panel', id: 'sp'});
        U.selectNode([]);
        const box = (k) => doc.querySelector(`#rbody [data-space="space"][data-k="${k}"]`);
        const fold = (k) => doc.querySelector(`#rbody td[data-space-fold="${k}"]`);
        const sum = (k) => fold(k)?.parentElement.querySelector('.spsum')?.textContent ?? null;
        const kTip = (k) => [...doc.querySelectorAll('#rbody td.k')].find(td => td.textContent === k)?.title;
        const fire = (e, v) => {e.value = v; e.dispatchEvent(new w.Event('change'));};
        const root = () => U.S.ui.panels.sp.space;
        await until(() => box('$'));
        out.folded = [fold('space').textContent, !!box('left'), sum('space')];
        fold('space').click();
        await until(() => box('left'));
        out.grey = [box('$').value, box('left').value, box('left').placeholder, box('item').placeholder];
        out.sel = [box('$').tagName, box('$').options[0].text, [...box('$').options].length > 2];
        out.tips = [box('$').title.startsWith('{left:10, '), fold('space').title.split('\n')[0], kTip('item'), kTip('orientation')];
        const n0 = U.undoOf().length;
        fire(box('item'), '5');
        await until(() => root()?.item === 5);
        fire(box('item'), '6');
        await until(() => root()?.item === 6);
        out.obj = [JSON.stringify(root()), U.undoOf().length - n0, fold('space').textContent];
        fold('space').click();
        await until(() => !box('left'));
        out.sum = [box('$').value, sum('space')];
        fold('space').click();
        await until(() => box('left'));
        fire(box('$'), '');
        await until(() => root()?.$ === undefined);
        out.noBase = [JSON.stringify(root()), box('left').placeholder];
        fire(box('item'), '');
        await until(() => root() === undefined);
        U.edit(ui => {ui.panels.sp.space = 3;});
        await until(() => box('$')?.value === '3');
        out.num = [root(), box('top').placeholder, box('item').placeholder, box('$').selectedOptions[0].text];
        fire(box('$'), 'FRAME');
        await until(() => root() === 'FRAME');
        out.numOut = [root(), [...box('$').options].some(o => o.text.includes('數字'))];
        U.edit(ui => {ui.panels.sp.space = 'NOPE';});
        await until(() => box('$')?.value === 'NOPE');
        out.miss = [box('$').selectedOptions[0].text, box('$').className];
        fire(box('$'), '');
        await until(() => root() === undefined);
        U.selectNode([0]);
        const tb = (k) => doc.querySelector(`#rbody input[data-space="tabSpace"][data-k="${k}"]`);
        await until(() => fold('tabSpace'));
        out.tabFold = [fold('tabSpace').textContent, sum('tabSpace'), fold('tabSpace').parentElement.querySelector('.spsum .warn')?.textContent, !!tb('gap')];
        fold('tabSpace').click();
        fold('space').click();
        await until(() => tb('gap'));
        const keys = [...doc.querySelectorAll('#rbody [data-space="tabSpace"]')].map(e => e.dataset.k).join();
        const bad = [...doc.querySelectorAll('#rbody table.space td.k')].find(td => td.textContent === '⚠ itme');
        out.tabTips = [kTip('gap'), kTip('offset'), kTip('page'), kTip('align'), kTip('▸ padding')?.split('\n')[0], kTip('id')];
        out.tab = [keys, tb('gap').value, tb('left').placeholder, tb('offset').placeholder, bad?.title,
                   doc.querySelector('#rbody input[data-space="space"][data-k="left"]').placeholder];
        doc.querySelector('#rbody button[data-space-del="itme"]').click();
        await until(() => !('itme' in (U.S.ui.panels.sp.children[0].tabSpace ?? {})));
        out.del = JSON.stringify(U.S.ui.panels.sp.children[0].tabSpace);
        out.keep = [!!tb('gap'), fold('tabSpace').textContent];
        U.selectNode([]);
        await until(() => !tb('gap'));
        out.back = [fold('space').textContent, !!box('left')];
        } catch (e) {return {ERR: e.stack};}
        for (const o of [...U.S.open]) U.closeDoc(o);
        U.DOCS.delete('panels.sp');
        await U.reload(true);
        U.select({kind: 'panel', id: 'inv'});
        out.warns = (w.__warns ?? []).splice(0);
        return out;
    });
    if (sp.ERR) throw new Error(sp.ERR);
    t.eq('space：預設摺著、底照樣在、沒寫 key 沒摘要', JSON.stringify(sp.folded), '["▸ space",false,null]');
    t.eq('space：底＋格子、灰字＝底的值', JSON.stringify(sp.grey), '["FRAME","","10","10"]');
    t.eq('space：底＋格子＝{$,…}、同格連改一步 undo、改值不摺回去', JSON.stringify(sp.obj), '["{\\"$\\":\\"FRAME\\",\\"item\\":6}",1,"▾ space"]');
    t.eq('space：摺著＝只有底、沒有摘要', JSON.stringify(sp.sum), '["FRAME",null]');
    t.eq('tabSpace：摺著標 ⚠、沒有摘要、不強制展開', JSON.stringify(sp.tabFold), '["▸ ⚠ tabSpace",null,null,false]');
    t.eq('hover：底＝JSON、欄位名／space key／一般屬性＝說明', JSON.stringify(sp.tips),
         '[true,"內距＋子節點間距","子節點之間的間距","子節點排列方向：x＝橫排、y＝直排"]');
    t.eq('hover：tabSpace key、tabs 屬性、在父層裡怎麼排、id＝說明', JSON.stringify(sp.tabTips),
         '["分頁鈕跟內容頁的距離","第一顆分頁鈕離邊的距離","內容頁：scroll＝可以捲、sizer＝一般容器","在父層那一格裡怎麼對齊","自己外圍的留白","程式用 this.$(id) 拿這個元件"]');
    t.eq('同節點重畫不摺回去', JSON.stringify(sp.keep), '[true,"▾ tabSpace"]');
    t.eq('換節點＝摺回去', JSON.stringify(sp.back), '["▸ space",false]');
    t.eq('space：清掉底＝物件、灰字回預設', JSON.stringify(sp.noBase), '["{\\"item\\":6}","0"]');
    t.eq('space：底是下拉、（無）在最前、選著 FRAME 也列其他名字', JSON.stringify(sp.sel), '["SELECT","（無）",true]');
    t.eq('space：數字底原樣顯示＝只套四邊', JSON.stringify(sp.num), '[3,"3","0","3（數字）"]');
    t.eq('space：換成名字＝數字那項消失', JSON.stringify(sp.numOut), '["FRAME",false]');
    t.eq('space：查不到的名字 ⚠ 照樣選著、標紅', JSON.stringify(sp.miss), '["⚠ NOPE","bad"]');
    t.eq('tabSpace：7 格＋不認得的排最後、灰字＝預設、⚠ hover；內容頁 sizer 預設 0', JSON.stringify(sp.tab), '["$,left,right,top,bottom,item,gap,offset,itme","4","10","0","這個元件不認得","0"]');
    t.eq('不認得的 key ✕ 刪掉', sp.del, '{"gap":4}');
    t.eq('space 表單沒有警告', JSON.stringify(sp.warns), '[]');

    // 左欄窗格：面板／樣板固定高度、下緣把手上下拖、記 localStorage、雙擊回預設、元件樹至少留 80
    const pane = await t.page.evaluate(async () => {
        const w = window.__tools.S.frames.ui.contentWindow, doc = w.document, U = w.__ui;
        const until = async (f) => {for (let i = 0; i < 100; i++) {if (f()) return true; await new Promise(r => setTimeout(r, 50));} return false;};
        const P = doc.getElementById('ldocs'), tree = doc.getElementById('ltree'), I = doc.getElementById('issues');
        const grips = [...doc.querySelectorAll('.pane-grip')];
        const hgt = (e) => Math.round(e.getBoundingClientRect().height);
        const bottom = (e) => Math.round(e.getBoundingClientRect().bottom);
        const drag = (g, dy) => {
            const y = g.getBoundingClientRect().top;
            g.dispatchEvent(new PointerEvent('pointerdown', {button: 0, clientY: y, bubbles: true}));
            g.dispatchEvent(new PointerEvent('pointermove', {clientY: y + dy, bubbles: true}));
            g.dispatchEvent(new PointerEvent('pointerup', {clientY: y + dy, bubbles: true}));
        };
        const out = {def: P.style.height};
        out.order = [...doc.getElementById('left').children].map(e => e.id || e.className).join();
        const title = doc.getElementById('treeTitle');
        out.title = [title.firstChild.textContent, getComputedStyle(title).backgroundColor, getComputedStyle(P.querySelector('.sec')).backgroundColor,
                     getComputedStyle(P.querySelector('.tab.on')).backgroundColor, getComputedStyle(P.querySelector('.tab:not(.on)')).backgroundColor];
        const sb = P.querySelector('.sec').getBoundingClientRect(), [ra, rb] = [...P.querySelectorAll('.tab')].map(e => e.getBoundingClientRect());
        out.tabFill = [ra.left === sb.left, ra.right === rb.left, [ra, rb].every(r => r.top === sb.top && r.bottom === sb.bottom)];
        const h0 = hgt(tree);
        drag(grips[0], -30);
        out.drag = [P.style.height, hgt(tree) === h0 + 30, w.localStorage.getItem('tools.pane.ui.docs')];
        drag(grips[0], 10000);
        out.max = hgt(tree) >= 79;
        drag(grips[0], -10000);
        out.min = P.style.height;
        grips[0].dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        out.reset = [P.style.height, w.localStorage.getItem('tools.pane.ui.docs')];

        // 檢查清單：預設收起、按鈕開關（浮在元件樹上、不改它高度、記住）、數量變色、點一筆跳過去還開著
        const btn = doc.getElementById('btnIssues'), cnt = doc.getElementById('issueCount'), bar = doc.getElementById('ibar');
        out.iStart = [I.hidden, btn.textContent];
        const th = hgt(tree), tb = bottom(tree);
        btn.click();
        out.iOpen = [I.hidden, btn.textContent, hgt(I), hgt(tree) === th && bottom(tree) === tb, Math.round(I.getBoundingClientRect().bottom) <= Math.round(bar.getBoundingClientRect().top),
                     w.localStorage.getItem('tools.ui.issues')];
        await U.edit(ui => {ui.panels.p3 = {children: [{type: 'list', id: 'l'}]};});
        await until(() => cnt.querySelector('.err'));
        const err = cnt.querySelector('.err'), wrn = cnt.querySelector('.wrn');
        out.iCount = [err.textContent.startsWith('❌'), getComputedStyle(err).color, wrn?.textContent.startsWith('⚠'), getComputedStyle(wrn).color, !!cnt.querySelector('.ok')];
        [...I.children].find(e => e.textContent.startsWith('panels.p3 0'))?.click();
        await until(() => U.S.sel?.id === 'p3');
        out.iJump = [U.S.sel?.id, U.S.path?.join('.'), I.hidden];
        for (const [k, id] of [['panel', 'p3'], ['template', 'row9'], ['template', 'row2']]) await U.dropDoc(k, id);
        await until(() => !cnt.querySelector('.err'));
        out.iOk = [cnt.textContent, getComputedStyle(cnt.querySelector('.ok') ?? cnt).color, I.textContent];
        btn.click();
        out.iClose = [I.hidden, btn.textContent, w.localStorage.getItem('tools.ui.issues')];
        return out;
    });
    t.eq('左欄順序：清單（tag）｜把手｜元件｜檢查列', pane.order, 'ldocs,pane-grip,ltree,ibar,status');
    t.eq('預設高度 320', pane.def, '320px');
    t.eq('tag 貼滿：左貼齊、兩個相連、上下撐滿', JSON.stringify(pane.tabFill), '[true,true,true]');
    t.eq('元件標題黃底帶目前 id；tag 列左欄底色、選中的 tag 黃、沒選中的左欄底色', JSON.stringify(pane.title), '["元件inv","rgb(201, 162, 39)","rgb(37, 39, 43)","rgb(201, 162, 39)","rgb(37, 39, 43)"]');
    t.eq('拖清單｜元件把手：元件跟著變、記住', JSON.stringify(pane.drag), '["290px",true,"290"]');
    t.check('拖太下面：元件樹至少留 80', pane.max);
    t.eq('拖太上面：最少 40', pane.min, '40px');
    t.eq('雙擊回預設、清掉記住的', JSON.stringify(pane.reset), '["320px",null]');
    t.eq('檢查清單預設收起', JSON.stringify(pane.iStart), '[true,"▴ 檢查"]');
    t.eq('按鈕展開：200 高、浮在元件樹上不改它、在按鈕列上面、記住', JSON.stringify(pane.iOpen), '[false,"▾ 檢查",200,true,true,"1"]');
    t.eq('數量：錯誤紅、警告橘', JSON.stringify(pane.iCount), '[true,"rgb(255, 102, 102)",true,"rgb(255, 170, 68)",false]');
    t.eq('點一筆跳過去、清單還開著', JSON.stringify(pane.iJump), '["p3","0",false]');
    t.eq('沒問題：綠色 ✔、清單寫沒有問題', JSON.stringify(pane.iOk), '["✔","rgb(102, 204, 102)","沒有問題"]');
    t.eq('按鈕收起、清掉記住的', JSON.stringify(pane.iClose), '[true,"▴ 檢查",null]');

    // tabs 的頁：預覽顯示第一頁；樹選到第二頁裡的節點＝預覽切到那一頁（只是顯示，不寫草稿）、選回第一頁的切回來
    const pg = await t.page.evaluate(async () => {
        const w = window.__tools.S.frames.ui.contentWindow, doc = w.document, U = w.__ui;
        const until = async (f) => {for (let i = 0; i < 100; i++) {if (f()) return true; await new Promise(r => setTimeout(r, 50));} return false;};
        const lab = () => doc.getElementById('game').contentWindow.__ul;
        await U.edit(ui => {ui.panels.pt = {children: [{type: 'tabs', id: 'tb', page: 'sizer', tabs: [{text: 'A', name: 'pa'}, {text: 'B', name: 'pb'}], children: [
            {type: 'panel', id: 'pa', children: [{type: 'rect', id: 'ra', width: 40, height: 40}]},
            {type: 'panel', id: 'pb', children: [{type: 'rect', id: 'rb', width: 80, height: 20}]},
        ]}]};});
        await until(() => doc.querySelector('.docs .item[data-id="pt"]'));
        doc.querySelector('.docs .item[data-id="pt"]').click();
        await until(() => lab()._id === 'pt' && lab()._frame?.$('pb'));
        const v = () => [lab()._frame.$('pa').visible, lab()._frame.$('pb').visible];
        const out = {start: v(), issues: U.S.issues.filter(x => x.where === 'panels.pt' && x.level === 'error').length};
        U.selectNode([0, 1, 0]);
        await until(() => lab()._frame.$('pb').visible);
        const b = lab()._bounds('0.1.0');
        out.second = [...v(), lab()._sel, Math.round(b.width), lab()._hit(b.centerX, b.centerY)];
        U.selectNode([0, 0]);
        await until(() => lab()._frame.$('pa').visible);
        out.back = v();
        await U.dropDoc('panel', 'pt');
        return out;
    });
    t.eq('tabs 的頁：預覽先顯示第一頁、沒有檢查問題', JSON.stringify([pg.start, pg.issues]), '[[true,false],0]');
    t.eq('樹選到第二頁裡的節點＝預覽切過去、點得到', JSON.stringify(pg.second), '[false,true,"0.1.0",80,"0.1.0"]');
    t.eq('選回第一頁＝切回來', JSON.stringify(pg.back), '[true,false]');
});
