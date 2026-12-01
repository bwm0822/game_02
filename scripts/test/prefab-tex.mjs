// 場景分頁選圖器／放置面板擺設分頁右鍵：圖改名／刪除（docs/prefab.md「圖改名／刪除」）
// 改名共用圖片分頁的（所有引用一起改、沒有 undo）＋草稿跟著換；刪除＝搬到 .tbd、有引用擋、檔案動作跟 json 同一筆 undo
import {run} from './harness.mjs'

run('prefab-tex', async t => {
    await t.page.goto(new URL('/tools/#scene', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__sc);
    const r = await t.page.evaluate(async () => {
        const T = window.__tools, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f, n = 500) => {for (let i = 0; i < n && !await f(); i++) await sleep(20); return f();};
        const win = T.S.frames.scene.contentWindow, sc = win.__sc, doc = win.document;

        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        const png = await (await fetch('/assets/textures/props/Barrel.png')).blob();
        const tpf = await dir(proj, 'public', 'assets', 'textures', 'prefabs', 'tpf');
        for (const n of ['zz-a', 'zz-b', 'zz-d']) await write(tpf, `${n}.png`, png);
        await write(await dir(proj, 'public', 'assets', 'textures', 'prefabs'), 'prefab-tpf.png', png);
        await write(json, 'item.json', '{}');
        await write(json, 'role.json', '{}');
        await write(json, 'particle.json', JSON.stringify({smoke: {img: 'zz-b', mode: 'stream'}}));
        await write(json, 'prefab.json', JSON.stringify({tpf: {parts: [{img: 'zz-a'}, {img: 'zz-b', y: -4}]}, other: {parts: [{img: 'zz-a', x: 3}]}}, null, 2) + '\n');
        // 擺設放在沒選的場景（sandbox 不建，不會去載假的 key）
        // prefabs/ 以外的圖：sheet（擺設用格子 zz-s:2）
        const props = await dir(proj, 'public', 'assets', 'textures', 'props');
        await write(props, 'zz-s.png', png);
        await write(props, 'zz-s_sheet.json', '{"w": 8}');
        await write(await dir(proj, 'tools'), 'scenes.json', JSON.stringify({測試: {map: 'sandbox', prefabs: [{key: 'f1', prefab: 'other', x: 100, y: 100}]}, 別的: {map: 'sandbox', props: [{key: 'p1', img: 'zz-a', x: 0, y: 0}, {key: 'p2', img: 'zz-s:2', x: 0, y: 0}, {key: 'p3', img: 'file:images/x.png', x: 0, y: 0}]}}, null, 2) + '\n');

        const read = async (d, name) => {await sc.flush(); const fh = await d.getFileHandle(name).catch(() => null); return fh ? JSON.parse(await (await fh.getFile()).text()) : null;};
        const pfDisk = () => read(json, 'prefab.json');
        const scDisk = async () => read(await dir(proj, 'tools'), 'scenes.json');
        const has = async (d, n) => !!await d.getFileHandle(n).catch(() => null);
        const tbdDir = async () => (await dir(proj, 'public', 'assets', 'textures', '.tbd', 'prefabs', 'tpf'));
        // 圖片清單讀的是真的 textures.json：假的 key 自己塞（每次更新清單會被洗掉）
        const fake = (...keys) => {for (const k of keys) sc.IC.IMAGES[k] = `/assets/textures/prefabs/tpf/${k}.png`;};
        const dlg = doc.getElementById('dlgAsk');
        const answer = async (v) => {await until(() => dlg.open); const txt = dlg.textContent; dlg.close(v); await sleep(50); return txt;};
        const statusText = () => doc.getElementById('status').textContent;

        await until(() => sc.S.ready);
        await T.setProject(proj);
        await until(() => sc.S.root);
        await sc.flush();
        sc.select('測試');

        // 選單：改名＝所有圖（Tiled 縮圖除外），刪除＝只有 prefabs/<id>/ 的
        fake('zz-a', 'zz-b', 'zz-d');
        sc.IC.IMAGES['prefab-tpf'] = '/assets/textures/prefabs/prefab-tpf.png';
        const menuText = (key) => {const m = sc.texMenu(key, {clientX: 0, clientY: 0}); const t = doc.querySelector('.ctxmenu')?.textContent ?? null; doc.querySelector('.ctxmenu')?.remove(); return m && t;};
        out.menuable = [menuText('zz-a'), menuText('prefab-tpf'), menuText('Barrel')];
        // 放置面板擺設分頁：圖片列右鍵同一份選單
        sc.panel.open({clientX: 30, clientY: 30}, {wx: 0, wy: 0});
        doc.querySelector('.addpanel [data-tab="prop"]').click();
        const pq = doc.querySelector('.addpanel input.q');
        pq.value = 'Barrel';
        pq.dispatchEvent(new win.Event('input'));
        doc.querySelector('.addpanel .prow[data-prop="Barrel"]')?.dispatchEvent(new win.MouseEvent('contextmenu', {bubbles: true, clientX: 40, clientY: 40}));
        out.panelMenu = doc.querySelector('.ctxmenu')?.textContent ?? null;
        doc.querySelector('.ctxmenu')?.remove();
        sc.panel.close();

        // 檔名檢查
        const bad = [];
        for (const n of ['', 'a b', 'prefab-x', 'ZZ-A', 'zz-b'])
        {
            fake('zz-a');
            bad.push([await sc.renameTex('zz-a', n), statusText()]);
        }
        out.bad = bad.map(([v, s]) => [v, s.slice(0, 8)]);

        // 改名：png 改名、prefab.json（兩筆）＋scenes.json 一起改
        fake('zz-a');
        out.rename = [await sc.renameTex('zz-a', 'zz-c'), await has(tpf, 'zz-c.png'), await has(tpf, 'zz-a.png'),
                      (await pfDisk()).tpf.parts[0].img, (await pfDisk()).other.parts[0].img, (await scDisk()).別的.props[0].img];
        // 沒有 undo：改回原名再改回來
        fake('zz-c');
        await sc.renameTex('zz-c', 'zz-a');
        out.back = [await has(tpf, 'zz-a.png'), await has(tpf, 'zz-c.png'), (await pfDisk()).tpf.parts[0].img, (await scDisk()).別的.props[0].img];
        fake('zz-a');
        await sc.renameTex('zz-a', 'zz-c');
        out.again = [await has(tpf, 'zz-c.png'), (await pfDisk()).other.parts[0].img];

        // 別處（particle.json）的引用也一起改
        fake('zz-b');
        out.other = [await sc.renameTex('zz-b', 'zz-x'), await has(tpf, 'zz-x.png'), (await read(json, 'particle.json')).smoke.img, (await pfDisk()).tpf.parts[1].img];

        // 對話框（共用圖片分頁的）：列出會一起改的；取消不改
        const pd0 = sc.renameTex('zz-x');
        const dt = await answer('cancel');
        out.dlg = [dt.includes('會一起改（2 處）'), dt.includes('particle.json：smoke.img'), await pd0, await has(tpf, 'zz-x.png')];

        // 擺設右鍵「改圖名…」：sheet 寫整張、file: 圖沒有；改 sheet＝_sheet.json 一起、key:frame 換前半
        sc.IC.SHEETS['zz-s'] = {url: '/assets/textures/props/zz-s.png', fw: 8, fh: 8};
        const props2 = (await scDisk()).別的.props;
        out.propItems = [sc.propRenameItems(props2[1]).map(x => x[0]), sc.propRenameItems(props2[2]).length];
        out.sheet = [await sc.renameTex('zz-s', 'zz-t'), await has(props, 'zz-t.png'), await has(props, 'zz-t_sheet.json'), await has(props, 'zz-s_sheet.json'), (await scDisk()).別的.props[1].img];

        // 刪除：有引用（prefab 零件）擋
        fake('zz-c');
        const pd = sc.deleteTex('zz-c', true);
        out.delBlockText = (await answer('ok')).includes('prefab.json');
        out.delBlock = [await pd, await has(tpf, 'zz-c.png')];
        // 沒人用：搬到 .tbd、undo 搬回來
        fake('zz-d');
        out.del = [await sc.deleteTex('zz-d', true), await has(tpf, 'zz-d.png'), await has(await tbdDir(), 'zz-d.png')];
        await sc.undo();
        await sc.flush();
        out.delUndo = [await has(tpf, 'zz-d.png'), await has(await tbdDir(), 'zz-d.png')];
        // prefabs/ 以外也能刪：maps/ 單張、sheet 整張（_sheet.json 一起）、undo 一起搬回；sheet 有人用格子擋
        const maps = await dir(proj, 'public', 'assets', 'textures', 'maps', 'zz');
        await write(maps, 'zz-m.png', png);
        await write(props, 'zz-v.png', png);
        await write(props, 'zz-v_sheet.json', '{"w": 8}');
        const tbdOf = (...p) => dir(proj, 'public', 'assets', 'textures', '.tbd', ...p);
        out.delMaps = [await sc.deleteTex('zz-m', true), await has(maps, 'zz-m.png'), await has(await tbdOf('maps', 'zz'), 'zz-m.png')];
        out.delSheet = [await sc.deleteTex('zz-v', true), await has(props, 'zz-v.png'), await has(props, 'zz-v_sheet.json'),
                        await has(await tbdOf('props'), 'zz-v.png'), await has(await tbdOf('props'), 'zz-v_sheet.json')];
        await sc.undo();
        await sc.flush();
        out.delSheetUndo = [await has(props, 'zz-v.png'), await has(props, 'zz-v_sheet.json'), await has(await tbdOf('props'), 'zz-v_sheet.json')];
        const pt = sc.deleteTex('zz-t', true);
        out.delSheetBlock = [(await answer('ok')).includes('scenes.json'), await pt, await has(props, 'zz-t_sheet.json')];

        // 草稿中改名：草稿（含 undo 快照、base）跟著換，草稿還在；儲存寫新 key
        sc.pickRole('f1');
        await sc.setPart('other', 0, {y: 7});
        out.draft0 = !!sc.S.draft;
        fake('zz-c');
        await sc.renameTex('zz-c', 'zz-e');
        const d = sc.S.draft;
        out.draft = [!!d, d?.pf.parts[0].img, d?.undo.map(s => s.pf.parts[0].img), JSON.parse(d?.base ?? 'null')?.parts[0].img, (await pfDisk()).other.parts[0].img, (await pfDisk()).tpf.parts[0].img];
        await sc.saveDraft();
        out.draftSave = [(await pfDisk()).other.parts[0], sc.S.draft];
        return out;
    });

    t.eq('右鍵選單：所有圖都有改名＋刪除、Tiled 縮圖沒有', JSON.stringify(r.menuable), JSON.stringify(['改名…刪除（搬到 .tbd）', null, '改名…刪除（搬到 .tbd）']));
    t.eq('放置面板擺設分頁：圖片列右鍵改名＋刪除', r.panelMenu, '改名…刪除（搬到 .tbd）');
    t.eq('檔名不合法：空白／有空白／prefab-／只差大小寫／撞 key 都擋', JSON.stringify(r.bad.map(([v]) => v)), JSON.stringify([null, null, null, null, null]));
    t.check('檔名不合法有說原因', r.bad.every(([, s]) => s), JSON.stringify(r.bad));
    t.eq('改名：png 改名、prefab.json 兩筆＋scenes.json 擺設一起改', JSON.stringify(r.rename), JSON.stringify([{to: 'zz-c'}, true, false, 'zz-c', 'zz-c', 'zz-c']));
    t.eq('改回原名：png、json 都回去', JSON.stringify(r.back), JSON.stringify([true, false, 'zz-a', 'zz-a']));
    t.eq('再改一次', JSON.stringify(r.again), JSON.stringify([true, 'zz-c']));
    t.eq('別處（particle.json）的引用一起改', JSON.stringify(r.other), JSON.stringify([{to: 'zz-x'}, true, 'zz-x', 'zz-x']));
    t.eq('對話框列出會一起改的、取消不改', JSON.stringify(r.dlg), JSON.stringify([true, true, null, true]));
    t.eq('擺設右鍵改圖名：sheet 寫整張、file: 圖沒有', JSON.stringify(r.propItems), JSON.stringify([['改圖名…（整張 sheet：zz-s）'], 0]));
    t.eq('改 sheet：_sheet.json 一起、擺設的 key:frame 換前半', JSON.stringify(r.sheet), JSON.stringify([{to: 'zz-t'}, true, true, false, 'zz-t:2']));
    t.check('刪除有引用：擋下並列出', r.delBlockText);
    t.eq('刪除擋下：檔案還在', JSON.stringify(r.delBlock), JSON.stringify([null, true]));
    t.eq('刪除：搬到 .tbd/prefabs/<id>/', JSON.stringify(r.del), JSON.stringify([{gone: true}, false, true]));
    t.eq('undo 刪除：搬回來', JSON.stringify(r.delUndo), JSON.stringify([true, false]));
    t.eq('刪 maps/ 的圖：搬到 .tbd/maps/…', JSON.stringify(r.delMaps), JSON.stringify([{gone: true}, false, true]));
    t.eq('刪 sheet：png＋_sheet.json 一起搬', JSON.stringify(r.delSheet), JSON.stringify([{gone: true}, false, false, true, true]));
    t.eq('undo 刪 sheet：兩個一起搬回', JSON.stringify(r.delSheetUndo), JSON.stringify([true, true, false]));
    t.eq('sheet 有人用格子（key:frame）：擋下', JSON.stringify(r.delSheetBlock), JSON.stringify([true, null, true]));
    t.check('改零件開始草稿', r.draft0);
    t.eq('草稿中改名：草稿、草稿 undo 快照、base 都換新 key，prefab.json 也改了', JSON.stringify(r.draft), JSON.stringify([true, 'zz-e', ['zz-e'], 'zz-e', 'zz-e', 'zz-e']));
    t.eq('儲存草稿：寫新 key', JSON.stringify(r.draftSave), JSON.stringify([{img: 'zz-e', x: 3, y: 7}, null]));
});
