// 美術清單（tools/art）：讀真的 tools/art.json 進 OPFS 假專案，驗證清單、進度、改名連動、undo、存檔合併
import fs from 'fs'
import {run} from './harness.mjs'

const read = (f) => fs.readFileSync(f, 'utf8').replaceAll('\r\n', '\n');     // autocrlf 取出來會是 CRLF，工具一律寫 LF
const files = {art: read('tools/art.json'), prefab: read('public/assets/json/prefab.json'), usage: read('public/assets/json/usage.json')};

run('art', async t => {
    await t.page.goto(new URL('tools/art/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__art);

    const r = await t.page.evaluate(async (files) => {
        const A = window.__art, S = A.S, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const root = await navigator.storage.getDirectory();
        for await (const name of root.keys()) await root.removeEntry(name, {recursive: true});
        const dir = async (...names) => {let d = root; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, text) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const tools = await dir('tools'), json = await dir('public', 'assets', 'json');
        const disk = async () => (await (await tools.getFileHandle('art.json')).getFile()).text();
        await write(tools, 'art.json', files.art);
        await write(json, 'prefab.json', files.prefab);
        await write(json, 'usage.json', files.usage);
        await A.setRoot(root);

        out.warns = ['prefabs', 'images', 'sheets'].flatMap(k => Object.keys(S.data[k]).flatMap(id => A.warns(k, id).map(w => `${id}：${w}`)));
        out.rows = ['prefabs', 'images', 'sheets'].every(k => {A.go(k, null); return document.querySelectorAll('#view table tbody tr').length === Object.keys(S.data[k]).length;});
        // 每一筆的表單都開得起來
        out.forms = 0;
        for (const k of ['prefabs', 'images', 'sheets']) for (const id of Object.keys(S.data[k])) {A.go(k, id); if ($('view').querySelector('[data-k=id]')?.value === id) out.forms++;}
        out.total = ['prefabs', 'images', 'sheets'].reduce((n, k) => n + Object.keys(S.data[k]).length, 0);
        // 有寫提示詞的分組：代換乾淨、每張圖都列到，畫面上可以複製
        const wrote = Object.keys(S.data.sheets).filter(id => S.data.sheets[id].prompt);
        out.prompt = wrote.map(id => {
            const p = A.compose(id), imgs = Object.keys(S.data.images).filter(k => S.data.images[k].sheet === id);
            A.go('sheets', id);
            return [!/\{\w+\}/.test(p), imgs.every(k => p.includes(`（${k}，`)), p.includes(S.data.style), $('view').querySelector('.out').textContent === p, !$('view').querySelector('[data-k=copyPrompt]').disabled].every(Boolean) ? id : `✘${id}`;
        }).join();
        await A.save();
        out.round = await disk() === files.art;

        // 固定資料測行為：a 的圖已經在遊戲裡、也換上了；b 還沒圖
        const fix = {style: 's', sheets: {s1: {lab: '組', cols: 2, rows: 1}},
            images: {torch: {lab: '火把', sheet: 's1', w: 1, h: 1, use: 'prefab'}, 'zz-b': {lab: '乙', sheet: 's1', w: 1, h: 1, use: 'prefab'}},
            prefabs: {a: {lab: '甲', grp: 'g', mode: 'redo', imgs: ['torch']}, b: {lab: '乙', grp: 'g', mode: 'new', usage: 'deco', imgs: ['zz-b', 'torch'], keep: 1}}};
        await write(tools, 'art.json', JSON.stringify(fix, null, 2));
        await write(json, 'prefab.json', JSON.stringify({a: {parts: [{img: 'torch'}]}}));
        await A.setRoot(root);
        out.state = [A.state('prefabs', 'a'), A.state('prefabs', 'b'), A.state('images', 'torch'), A.state('images', 'zz-b'), A.state('sheets', 's1')].map(s => s.join()).join('|');
        out.table = A.nameTable('s1');
        A.moveImage('zz-b', -1);
        out.moved = A.nameTable('s1');
        A.go('images', 'zz-b');
        A.rename('images', 'zz-b', 'zz-c');
        out.rename = [S.data.prefabs.b.imgs.join(), S.sel, S.data.prefabs.b.keep].join('|');
        A.rename('images', 'zz-c', 'torch');
        A.remove('images', 'zz-c');
        A.remove('sheets', 's1');
        out.blocked = [(window.__warns ?? []).length, Object.keys(S.data.images).join()].join('|');
        A.rename('sheets', 's1', 's2');
        out.sheet = S.data.images.torch.sheet;
        for (let i = 0; i < 3; i++) A.undo();
        out.undo = JSON.stringify(S.data) === JSON.stringify(fix);
        A.redo();
        out.redo = A.nameTable('s1');

        // 用畫面上的欄位改
        A.go('prefabs', 'b');
        const inp = document.querySelector('#view [data-k=lab]');
        inp.value = '改過';
        inp.dispatchEvent(new Event('change'));
        out.edit = [S.data.prefabs.b.lab, !$('dirty').hidden].join('|');
        // 外部同時改了別筆：合併
        const ext = structuredClone(fix);
        ext.prefabs.a.lab = '外部';
        await write(tools, 'art.json', JSON.stringify(ext, null, 2));
        const p = A.save();
        for (let i = 0; i < 100 && !$('dlgAsk').open; i++) await sleep(20);
        $('dlgAsk').close('merge');
        await p;
        const d = JSON.parse(await disk());
        out.merge = [d.prefabs.a.lab, d.prefabs.b.lab, d.prefabs.b.keep, $('dirty').hidden].join('|');
        S.filter = 'done';
        A.go('prefabs', null);
        out.filter = [...document.querySelectorAll('#list .item')].map(e => e.dataset.id).join();
        return out;
    }, files);

    t.check('art.json 沒有警告', !r.warns.length, r.warns.join('；'));
    t.check('三種總表列數正確', r.rows);
    t.eq('每一筆表單都開得起來', r.forms, r.total);
    t.check('提示詞代換乾淨、圖檔都列到', r.prompt.includes('ground') && r.prompt.includes('house') && !r.prompt.includes('✘'), r.prompt);
    t.check('沒改就存檔，檔案一字不差', r.round);
    t.eq('進度照現況算', r.state, 'ok,已換新圖|no,缺圖 1 張|ok,圖已到|no,還沒圖|no,1／2');
    t.eq('名稱表照順序', r.table, 'torch, zz-b');
    t.eq('搬順序', r.moved, 'zz-b, torch');
    t.eq('圖檔改名：prefab 跟著改、不認識的欄位保留', r.rename, 'zz-c,torch|zz-c|1');
    t.eq('撞名、有人用不能刪', r.blocked, '3|zz-c,torch');
    t.eq('分組改名：圖檔跟著改', r.sheet, 's2');
    t.check('undo 回到原樣', r.undo);
    t.eq('redo', r.redo, 'zz-b, torch');
    t.eq('表單改值、標未存', r.edit, '改過|true');
    t.eq('存檔合併外部修改', r.merge, '外部|改過|1|true');
    t.eq('篩選已完成', r.filter, 'a');

    // 從工具殼點得到
    await t.page.goto(new URL('/tools/#art', t.page.url()).href);
    t.check('殼裡有分頁', await t.page.waitForFunction(() => document.querySelector('[data-tab=art].on') && document.querySelector('iframe')?.contentWindow.__art, {timeout: 10000}).then(() => true, () => false));
});
