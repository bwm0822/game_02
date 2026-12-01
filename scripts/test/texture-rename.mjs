// 圖片分頁改名（tools/texture/rename.js）：引用原地換（排版不動）、src 只列、sheet／atlas 一起、tsj image＋name、檔名檢查、失敗還原
import {run} from './harness.mjs'

run('texture-rename', async t => {
    await t.page.goto(new URL('tools/texture/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tx);

    const r = await t.page.evaluate(async () => {
        const tx = window.__tx, S = tx.S, RN = tx.RN, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f) => {for (let i = 0; i < 250 && !f(); i++) await sleep(20); return f();};

        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const proj = await opfs.getDirectoryHandle('game', {create: true});
        const dirOf = async (path, create = true) => {let d = proj; for (const n of path.split('/')) d = await d.getDirectoryHandle(n, {create}); return d;};
        const split = (p) => [p.slice(0, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1)];
        const write = async (path, data) => {const [d, n] = split(path); const w = await (await (await dirOf(d)).getFileHandle(n, {create: true})).createWritable(); await w.write(data); await w.close();};
        const text = async (path) => {const [d, n] = split(path); return (await (await (await dirOf(d, false)).getFileHandle(n)).getFile()).text();};
        const exists = async (path) => text(path).then(() => true, () => false);
        const cv = Object.assign(document.createElement('canvas'), {width: 4, height: 4});
        const png = await new Promise(res => cv.toBlob(res));
        const T = 'public/assets/textures', J = 'public/assets/json';
        for (const p of ['props/c', 'props/z', 'icons/sh', 'maps/tiles/t', 'roles/at', '.tbd/x/old', 'prefabs/prefab-tpf']) await write(`${T}/${p}.png`, png);
        await write(`${T}/icons/sh_sheet.json`, '{"w": 2}');
        await write(`${T}/roles/at_atlas.json`, '{"frames": {}, "meta": {"image": "at.png"}}');
        // 怪排版：只換字串，其他位元組不動
        const item = '{\n    "it1": {"icon": "c", "grp": "c"},\n    "it2": {"icon": "sh:3"},\n    "c": {}\n}';
        await write(`${J}/item.json`, item);
        await write(`${J}/fx.json`, '{"burn":{"img":"c"}}');
        const map = JSON.stringify({layers: [{objects: [{name: 'c', properties: [{name: 'img', type: 'string', value: 'c'}, {name: 'prefab', type: 'string', value: 'c'}]}]}]}, null, 1);
        await write('public/assets/maps/m/map1.json', map);
        // Tiled 把 / 寫成 \/
        await write('public/assets/tilesets/tiles.tsj', '{ "image":"..\\/textures\\/maps\\/tiles\\/t.png",\n "name":"t",\n "tilewidth":2\n}');
        await write('tools/scenes.json', JSON.stringify({s: {props: [{key: 'p1', img: 'c'}]}}, null, 2) + '\n');
        await write('src/ui/x.js', "this.add.image(0, 0, 'c');\n");

        await tx.setRoot(proj);
        const ent = (key) => S.tex.find(e => e.key === key && !e.tbd);
        out.can = [RN.canRename(ent('c')), RN.canRename(S.tex.find(e => e.key === 'old')), RN.canRename(ent('prefab-tpf'))];
        const keys = S.tex.filter(e => !e.tbd).map(e => e.key);
        out.bad = ['', 'a b', 'p-x', 'prefab-x', 'C', 'Z'].map(n => !!RN.nameError(n, 'c', keys));

        // 按鈕：單選才能按；對話框列出會一起改的＋src
        tx.click({}, ent('c').path);
        out.btn = !$('btnRename').disabled;
        let p = tx.rename(ent('c'));
        await until(() => $('dlgAsk').open);
        const dt = $('dlgAsk').textContent;
        out.dlg = [dt.includes('item.json：it1.icon'), dt.includes('scenes.json：s.props.0.img'), dt.includes('src/ui/x.js'), dt.includes('maps/m/map1.json：layers.0.objects.0.properties.0.value')];
        const inp = $('dlgAsk').querySelector('input'), ok = $('dlgAsk').querySelector('button[value=ok]');
        inp.value = 'z'; inp.dispatchEvent(new Event('input'));
        out.dlgBad = ok.disabled;
        inp.value = 'c2'; inp.dispatchEvent(new Event('input'));
        $('dlgAsk').close('ok');
        const res = await p;
        out.files = [await exists(`${T}/props/c2.png`), await exists(`${T}/props/c.png`)];
        out.item = await text(`${J}/item.json`) === item.replace('"icon": "c"', '"icon": "c2"');
        out.fx = await text(`${J}/fx.json`);
        const m = JSON.parse(await text('public/assets/maps/m/map1.json'));
        out.map = [m.layers[0].objects[0].properties.map(x => x.value).join(','), m.layers[0].objects[0].name, await text('public/assets/maps/m/map1.json') === map.replace('"value": "c"', '"value": "c2"')];
        out.scenes = JSON.parse(await text('tools/scenes.json')).s.props[0].img;
        out.src = res?.src;
        out.status = $('status').textContent;
        out.sel = [...S.sel];

        // sheet：_sheet.json 一起改名、key:frame 換前半
        await tx.rename(ent('sh'), 'sh2');
        out.sheet = [await exists(`${T}/icons/sh2.png`), await exists(`${T}/icons/sh2_sheet.json`), await exists(`${T}/icons/sh_sheet.json`), JSON.parse(await text(`${J}/item.json`)).it2.icon];
        // atlas：meta.image 跟著換
        await tx.rename(ent('at'), 'at2');
        out.atlas = [await exists(`${T}/roles/at2_atlas.json`), JSON.parse(await text(`${T}/roles/at2_atlas.json`)).meta.image];
        // tsj：image 路徑＋name
        await tx.rename(ent('t'), 't2');
        const tsText = await text('public/assets/tilesets/tiles.tsj'), ts = JSON.parse(tsText);
        out.tsj = [ts.image, ts.name, tsText.includes('"..\\/textures\\/maps\\/tiles\\/t2.png"'), $('status').textContent.includes('Tiled')];

        // 改回原名＝undo
        await tx.rename(ent('c2'), 'c');
        out.back = [await text(`${J}/item.json`) === item.replace('"icon": "sh:3"', '"icon": "sh2:3"'), await exists(`${T}/props/c.png`)];

        // 失敗還原：計畫做完別處又改了 item.json → 擋下、檔案搬回、已寫的還原
        const plan = await RN.planRename(proj, ent('c'), 'c3', S.refs);
        await write(`${J}/item.json`, item + ' ');
        let err = '';
        try {await RN.applyRename(proj, ent('c'), 'c3', plan);} catch (x) {err = x.message;}
        out.fail = [err.includes('item.json'), await exists(`${T}/props/c.png`), await exists(`${T}/props/c3.png`), JSON.parse(await text(`${J}/fx.json`)).burn.img];
        return out;
    });

    t.eq('能改名：一般圖可以、.tbd／Tiled 縮圖不行', JSON.stringify(r.can), JSON.stringify([true, false, false]));
    t.eq('檔名檢查：空白／有空白／p-／prefab-／只差大小寫／撞名', JSON.stringify(r.bad), JSON.stringify([true, true, true, true, true, true]));
    t.check('單選時改名鈕可按', r.btn);
    t.eq('對話框列出 item／scenes／src／地圖', JSON.stringify(r.dlg), JSON.stringify([true, true, true, true]));
    t.check('撞名時確定鈕反灰', r.dlgBad);
    t.eq('png 改名', JSON.stringify(r.files), JSON.stringify([true, false]));
    t.check('item.json 只換放圖的字串、排版不動（grp、物件 key 不動）', r.item);
    t.eq('fx.json 的 img', r.fx, '{"burn":{"img":"c2"}}');
    t.eq('地圖：value 換、prefab 屬性跟物件 name 不動、排版不動', JSON.stringify(r.map), JSON.stringify(['c2,c', 'c', true]));
    t.eq('scenes.json 擺設', r.scenes, 'c2');
    t.eq('src 只列出來', JSON.stringify(r.src?.map(s => s.split(' ')[0])), JSON.stringify(['src/ui/x.js']));
    t.check('狀態列寫改了幾處＋src 要手動改', /c → c2（改了 4 處，src 有 1 處要手動改）/.test(r.status), r.status);
    t.eq('選取跟到新檔', JSON.stringify(r.sel), JSON.stringify(['textures/props/c2.png']));
    t.eq('sheet：_sheet.json 一起、key:frame 換前半', JSON.stringify(r.sheet), JSON.stringify([true, true, false, 'sh2:3']));
    t.eq('atlas：_atlas.json 一起、meta.image 換', JSON.stringify(r.atlas), JSON.stringify([true, 'at2.png']));
    t.eq('tsj：image 路徑＋name', JSON.stringify(r.tsj.slice(0, 2)), JSON.stringify(['../textures/maps/tiles/t2.png', 't2']));
    t.check('tsj：照 Tiled 寫 \\/', r.tsj[2]);
    t.check('改到 tsj 提醒 Tiled 重新載入', r.tsj[3]);
    t.eq('改回原名', JSON.stringify(r.back), JSON.stringify([true, true]));
    t.eq('失敗：擋下、png 搬回、已寫的還原', JSON.stringify(r.fail), JSON.stringify([true, true, false, 'c']));
});
