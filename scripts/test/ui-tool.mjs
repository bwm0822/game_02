// 介面分頁（tools/ui）＋ /?uilab 預覽：OPFS 當專案根目錄，驗證清單／節點樹、預覽建出面板＋選取框、表單改欄位立刻寫檔、新增／搬移／刪除節點、樣板改名連帶改 list、undo
import {run} from './harness.mjs'
import fs from 'fs'

const UI_JSON = fs.readFileSync('./public/assets/json/ui.json', 'utf8');
const LOCAL = fs.readFileSync('./public/assets/json/local.json', 'utf8');
const INV_JS = fs.readFileSync('./src/ui/uiinv.js', 'utf8');

run('ui-tool', async t => {
    await t.page.goto(new URL('tools/#ui', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__ui);

    const r = await t.page.evaluate(async (UI_JSON, LOCAL, INV_JS) => {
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
        await write(await dir(proj, 'src', 'ui'), 'uiinv.js', INV_JS);
        // 工具正在寫的時候讀會 NotReadableError，重試
        const diskText = async () => {for (let i = 0; ; i++) {try {return await (await (await json.getFileHandle('ui.json')).getFile()).text();} catch (e) {if (i > 20) throw e; await sleep(25);}}};
        const disk = async () => JSON.parse(await diskText());

        localStorage.removeItem('tools.ui.sel');
        await T.setProject(proj);
        if (!await until(() => doc.querySelector('#list .item[data-id="inv"]'))) throw new Error(`清單沒有 inv：${doc.getElementById('list').textContent}｜${doc.getElementById('status').textContent}｜${JSON.stringify(win.__warns ?? [])}`);
        const lab = () => doc.getElementById('game').contentWindow.__ul;
        await until(() => U.S.ready && lab(), 600);
        out.list = [...doc.querySelectorAll('#list .item')].map(e => e.dataset.id).join();
        out.noIssue = U.S.issues.length;

        doc.querySelector('#list .item[data-id="inv"]').click();
        await until(() => lab()._frame && lab()._id === 'inv');
        out.tree = doc.querySelectorAll('#tree .item').length;
        out.built = [lab()._frame.constructor.name, lab()._objs.size, lab()._frame.$type('equip').length];

        // 點節點 → 預覽的選取框
        doc.querySelector('#tree .item[data-path="1"]').click();
        await until(() => lab()._sel?.join('.') === '1');
        out.selBox = lab()._g.commandBuffer.length > 0;
        out.form = doc.querySelector('#right .sec').textContent.startsWith('panel');

        // 表單改 id → 立刻寫檔、短節點一行
        const idInp = doc.querySelector('#right input[placeholder^="程式用"]');
        idInp.value = 'eqbox';
        idInp.dispatchEvent(new Event('change'));
        await until(async () => (await disk()).panels.inv.children[1].id === 'eqbox');
        out.idSaved = (await disk()).panels.inv.children[1].id;
        out.compact = (await diskText()).includes('{"type": "equip", "slot": 1, "cat": "HELMET"}');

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

        // undo 兩次回到加 list 之前、redo 一次
        await U.undoRedo(true);
        out.undo1 = !!(await disk()).templates.row;
        await U.undoRedo(true);
        out.undo2 = (await disk()).panels.inv.children.findIndex(c => c.id === 'hello');
        await U.undoRedo(false);
        out.redo = (await disk()).panels.inv.children[0].id;

        // 刪除節點（Del）
        U.selectNode([0]);
        win.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete'}));
        await until(async () => !(await disk()).panels.inv.children.some(c => c.id === 'hello'));
        out.deleted = !(await disk()).panels.inv.children.some(c => c.id === 'hello');

        // 選樣板 → 預覽建樣板
        await U.edit(ui => {ui.templates.row2 = {type: 'panel', children: [{type: 'rect', id: 'box', width: 40, height: 30}]};});
        U.select({kind: 'template', id: 'row2'});
        await until(() => lab()._id === 'row2' && lab()._objs.get('0'));
        out.tpl = [lab()._objs.get('0').width, lab()._objs.get('0').height];
        out.warns = window.__warns ?? win.__warns ?? [];
        return out;
    }, UI_JSON, LOCAL, INV_JS);

    t.eq('清單有 inv', r.list, 'inv');
    t.eq('ui.json 沒有問題', r.noIssue, 0);
    t.check('節點樹列出所有節點', r.tree > 20, `${r.tree} 列`);
    t.eq('預覽照 ui.json 建出背包空殼', JSON.stringify(r.built.slice(0, 1).concat(r.built[2])), '["LabFrame",8]');
    t.check('節點都對到物件', r.built[1] === r.tree, `物件 ${r.built[1]}，節點 ${r.tree}`);
    t.check('點節點 → 預覽畫選取框、右欄表單', r.selBox && r.form);
    t.eq('表單改 id 立刻寫檔', r.idSaved, 'eqbox');
    t.check('短節點排成一行', r.compact);
    t.eq('新增節點預覽跟著建', r.added, '嗨');
    t.eq('搬到最前面', r.moved, 'hello');
    t.eq('搬完選到新位置', r.movedSel, '0');
    t.eq('list 照樣板填 3 列空殼', r.listRows, 3);
    t.eq('樣板有人用就沒警告', r.issues1.includes('沒有 list 用'), false);
    t.eq('undo：樣板拿掉', r.undo1, false);
    t.eq('undo 兩次：搬移退回（hello 回最後）', r.undo2, 4);
    t.eq('redo：搬移回來', r.redo, 'hello');
    t.check('Del 刪除節點', r.deleted);
    t.eq('預覽樣板', JSON.stringify(r.tpl), '[40,30]');
    t.eq('沒有警告', JSON.stringify(r.warns), '[]');
});
