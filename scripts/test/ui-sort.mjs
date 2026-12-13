// 介面分頁左欄排序鍵：⇅ 檔案順序 ⇄ A↓ 名字、面板／樣板共用 tools.ui.sort、元件 tag 沒鈕
import {run} from './harness.mjs'
import fs from 'fs'

const UI_JSON = fs.readFileSync('./public/assets/json/ui.json', 'utf8');
const LOCAL = fs.readFileSync('./public/assets/json/local.json', 'utf8');
const ROLE = fs.readFileSync('./public/assets/json/role.json', 'utf8');
const FILE_P = Object.keys(JSON.parse(UI_JSON).panels);
const FILE_T = Object.keys(JSON.parse(UI_JSON).templates);
const by = (a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'});

run('ui-sort', async t => {
    await t.page.goto(new URL('tools/#ui', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__ui);
    const r = await t.page.evaluate(async (UI_JSON, LOCAL, ROLE) => {
        const T = window.__tools, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f, n = 400) => {for (let i = 0; i < n && !await f(); i++) await sleep(25); return f();};
        const win = T.S.frames.ui.contentWindow, doc = win.document;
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
        await T.setProject(proj);
        await until(() => doc.querySelector('.docs .item[data-id="inv"]'));
        const ids = () => [...doc.querySelectorAll('.docs .item')].map(e => e.dataset.id).join();
        const btn = () => doc.getElementById('btnSort');
        const tab = (k) => doc.querySelector(`#ldocs .tab[data-tab="${k}"]`).click();
        tab('panel');
        if (btn().textContent === 'A↓') btn().click();
        out.file = [ids(), btn().textContent, win.localStorage.getItem('tools.ui.sort')];
        btn().click();
        out.name = [ids(), btn().textContent, win.localStorage.getItem('tools.ui.sort')];
        tab('template');
        out.tname = ids();
        btn().click();
        out.tfile = ids();
        tab('lib');
        out.lib = !!btn();
        return out;
    }, UI_JSON, LOCAL, ROLE);
    t.check('檔案順序', r.file[0] === FILE_P.join() && r.file[1] === '⇅' && r.file[2] !== 'name', JSON.stringify(r.file));
    t.check('切名字', r.name[0] === [...FILE_P].sort(by).join() && r.name[1] === 'A↓' && r.name[2] === 'name', JSON.stringify(r.name));
    t.check('樣板共用名字', r.tname === [...FILE_T].sort(by).join(), r.tname);
    t.check('樣板切回檔案', r.tfile === FILE_T.join(), r.tfile);
    t.check('元件 tag 沒鈕', !r.lib);
});
