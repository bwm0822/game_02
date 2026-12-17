// 自動載入圖片：scripts/textures.js 的檢查（假資料夾）、Preloader 照 textures.json 載、進地圖才載 textures/maps/、同一張圖只有一份 texture
import {run} from './harness.mjs'
import {run as gen} from '../textures.js'
import fs from 'fs'
import path from 'path'

const TOWN = 'm/m_04x05';
const INN = 'm_04x05/trump-inn-f1';
const TMP = './scripts/test/out/tex';

function fake(files, write = false)
{
    fs.rmSync(TMP, {recursive: true, force: true, maxRetries: 5});
    for (const [p, s] of Object.entries(files))
    {
        fs.mkdirSync(path.dirname(`${TMP}/${p}`), {recursive: true});
        fs.writeFileSync(`${TMP}/${p}`, s);
    }
    fs.mkdirSync(`${TMP}/tilesets`, {recursive: true});
    fs.mkdirSync(`${TMP}/json`, {recursive: true});
    return gen({assets: TMP, write});
}

run('textures', async t => {
    const real = gen({write: false});
    t.check('目前的 textures/ 檢查通過', real.ok, real.errors.join('；'));
    const committed = JSON.parse(fs.readFileSync('./public/assets/json/textures.json', 'utf8'));

    let r = fake({'textures/a/x.png': '', 'textures/b/x.png': ''});
    t.check('撞名報錯', !r.ok && /撞名「x」/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/.tbd/x.png': '', 'textures/b/x.png': ''});
    t.check('.tbd/ 不算撞名', r.ok, r.errors.join('；'));
    const sheet = JSON.stringify({w: 32});
    r = fake({'textures/a/x.png': '', 'textures/a/y_sheet.json': sheet});
    t.check('_sheet.json 找不到圖報錯', !r.ok && /找不到圖「y」/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/a/x.png': '', 'textures/b/x_atlas.json': '{}'});
    t.check('_atlas.json 不在圖的資料夾報錯', !r.ok && /找不到圖「x」/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/a/x.png': '', 'textures/a/x_sheet.json': sheet, 'textures/a/x_atlas.json': '{}'});
    t.check('同時有 _sheet 跟 _atlas 報錯', !r.ok && /同時有/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/maps/m.png': '', 'textures/maps/m_sheet.json': sheet});
    t.check('maps/ 底下有 _sheet.json 報錯', !r.ok && /以 tsj 為準/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/a/x.png': '', 'textures/a/x_sheet.json': sheet, 'tilesets/x.tsj': JSON.stringify({name: 'x', image: '../textures/a/x.png', tilewidth: 16, tileheight: 16, margin: 0, spacing: 0})});
    t.check('tsj 格子跟 _sheet.json 不一樣報錯', !r.ok && /不一樣/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/a/x.png': '', 'tilesets/x.tsj': JSON.stringify({name: 'x', image: '../textures/a/x.png', tilewidth: 32, tileheight: 32})});
    t.check('單張圖被當 tileset 用報錯', !r.ok && /要加 x_sheet\.json/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/a/x.png': '', 'textures/a/x_sheet.json': sheet, 'tilesets/x.tsj': JSON.stringify({name: 'y', image: '../textures/a/x.png', tilewidth: 32, tileheight: 32})});
    t.check('tsj name 跟檔名不一樣報錯', !r.ok && /name「y」/.test(r.errors[0]), r.errors.join('；'));
    r = fake({'textures/maps/m.png': '', 'textures/maps/t/g.png': '', 'textures/a/x.png': '', 'textures/a/s.png': '', 'textures/a/s_sheet.json': JSON.stringify({w: 16, margin: 1}),
              'tilesets/g.tsj': JSON.stringify({name: 'g', image: '../textures/maps/t/g.png', tilewidth: 16, tileheight: 8, margin: 2, spacing: 1})}, true);
    const out = r.ok && JSON.parse(fs.readFileSync(`${TMP}/json/textures.json`, 'utf8'));
    t.check('maps/ 不進一般清單', out && out.image.x && !out.image.m && !out.sheet.g, r.errors.join('；'));
    t.eq('maps/ 放 maps 區：單張圖＋tileset（格子照 tsj）', JSON.stringify(out?.maps), JSON.stringify({image: {m: 'textures/maps/m.png'}, sheet: {g: {url: 'textures/maps/t/g.png', w: 16, h: 8, margin: 2, spacing: 1}}}));
    t.eq('_sheet.json 讀成 spritesheet', JSON.stringify(out?.sheet?.s), JSON.stringify({url: 'textures/a/s.png', w: 16, h: 16, margin: 1, spacing: 0}));
    t.check('清單沒變回報 changed:false', r.changed && gen({assets: TMP}).changed === false);
    fs.rmSync(TMP, {recursive: true, force: true});

    await t.waitFor(d => d?.game.scene.isActive('MainMenu'), {what: '主選單'});
    const boot = await t.eval((d, tex) => {
        const tm = d.game.textures;
        const keys = [...Object.keys(tex.image), ...Object.keys(tex.sheet), ...Object.keys(tex.atlas)];
        return {
            missing: keys.filter(k => !tm.exists(k)),
            frames: Object.entries(tex.sheet).filter(([k, s]) => tm.get(k).frameTotal - 1 < 1).map(([k]) => k),
            lazy: ['terrain_tiles_v2', 'Full', 'well_01'].filter(k => tm.exists(k) && !Object.values(d.DB._prefabDB).some(pf => (pf.parts ?? []).some(p => p.img?.split(':')[0] === k))),
            lazyN: ['terrain_tiles_v2', 'Full', 'well_01'].filter(k => !Object.values(d.DB._prefabDB).some(pf => (pf.parts ?? []).some(p => p.img?.split(':')[0] === k))).length,
            cursors: tm.get('cursors').frameTotal - 1,
            pfMaps: Object.values(d.DB._prefabDB).flatMap(pf => (pf.parts ?? []).map(p => p.img?.split(':')[0]))
                .filter(k => k && (tex.maps.image[k] || tex.maps.sheet[k]) && !tm.exists(k)),
        };
    }, committed);
    t.eq('textures.json 的圖開機都載好', boot.missing.join(','), '');
    t.eq('prefab.json 用到的 maps 圖開機就載好', boot.pfMaps.join(','), '');
    t.eq('spritesheet 都有切格', boot.frames.join(','), '');
    t.check('還有 prefab 沒用到的 maps 圖可以測', boot.lazyN > 0);
    t.eq('textures/maps/ 的圖（prefab 沒用到的）開機不載', boot.lazy.join(','), '');
    t.eq('cursors 補邊後 14×13 格', boot.cursors, 182);

    // queueMaps（Preloader／sandbox 共用）：只排 maps 區有、還沒載的（Barrel 是一般圖、不排）
    const ml = await t.eval(async (d, tex) => {
        const sc = d.game.scene.getScene('MainMenu'), tm = d.game.textures;
        const {queueMaps, prefabKeys} = await import('/src/core/texlist.js');
        const img = 'well_01', sheet = Object.keys(tex.maps.sheet).find(k => k !== 'terrain_tiles_v2' && !tm.exists(k));
        const keys = prefabKeys({t_mp: {parts: [{img}, {img: `${sheet}:3`}, {img: 'Barrel'}, {light: {}}]}});
        sc.load.setPath('assets');
        const n = queueMaps(sc.load, tex, keys, k => tm.exists(k));
        await new Promise(res => {sc.load.once('complete', res); sc.load.start();});
        return {img, sheet, n, keys: [...keys], ok: [tm.exists(img), tm.exists(sheet) && tm.get(sheet).frameTotal > 4]};
    }, committed);
    t.eq('prefabKeys：png 零件的 key（去掉 :frame）', JSON.stringify(ml.keys), JSON.stringify([ml.img, ml.sheet, 'Barrel']));
    t.eq('queueMaps 只排 maps 區、沒載過的', ml.n, 2);
    t.eq('載完：單張圖＋tileset 切格', JSON.stringify(ml.ok), '[true,true]');

    await t.newGame();
    for (const map of [TOWN, INN])
    {
        await t.gotoMap(map);
        const m = await t.eval(d => {
            const tm = d.game.textures;
            const srcs = {};
            const files = tm.getTextureKeys().filter(k => !k.startsWith('minimap_') && tm.get(k).source[0].image instanceof HTMLImageElement);
            for (const k of files) (srcs[tm.get(k).source[0].image.src] ??= []).push(k);
            return {
                paths: files.filter(k => k.includes('/')),
                dup: Object.values(srcs).filter(ks => ks.length > 1).map(ks => ks.join('=')),
                bad: d.objs().filter(g => g.bb?.key && !tm.exists(g.bb.key)).map(g => `${g.id ?? g.name}:${g.bb.key}`),
            };
        });
        t.eq(`${map}：沒有用路徑當 key 的 texture`, m.paths.join(','), '');
        t.eq(`${map}：同一張圖沒有載兩份`, m.dup.join(','), '');
        t.eq(`${map}：物件的圖都存在`, m.bad.join(','), '');
    }
    t.check('進城後 textures/maps/ 的圖載進來了', await t.eval(d => d.game.textures.exists('terrain_tiles_v2')));

    // 載完 prefab 用 maps 單張圖跟 tileset 格子都畫得出來（圖在主選單時用 queueMaps 載的）
    const lm = await t.eval(async (d, ml) => {
        const gs = d.game.scene.getScene('GameScene');
        const {img, sheet, n, keys} = ml;
        d.DB._prefabDB.t_mp = {parts: [{img}, {img: `${sheet}:3`}, {img: 'Barrel'}]};
        const {default: Fixture} = await import('/src/items/fixture.js');
        const go = new Fixture(gs, d.GM.player.x + 96, d.GM.player.y);
        go.uid = 987670; go.bb.prefab = 't_mp'; go.init_prefab();
        const built = go.view._parts.filter(e => e.holder).map(e => e.holder.list[0].texture.key + (e.holder.list[0].frame.name !== '__BASE' ? `:${e.holder.list[0].frame.name}` : ''));
        go.emit('remove');
        delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[987670];
        delete d.DB._prefabDB.t_mp;
        return {img, sheet, n, built, keys};
    }, ml);
    t.eq('載完 prefab 的 maps 單張圖／tileset 格子都建出來', JSON.stringify(lm.built), JSON.stringify([lm.img, `${lm.sheet}:3`, 'Barrel']));

    const before = fs.readFileSync('./public/assets/json/textures.json', 'utf8');
    await t.page.goto(new URL('tools/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools);
    const heard = t.page.evaluate(() => new Promise(res => {
        const c = new BroadcastChannel('tools');
        c.onmessage = (e) => res(e.data);
        setTimeout(() => res(null), 10000);
    }));
    await t.page.click('#btnTextures');
    await t.page.waitForFunction(() => /圖片清單(已|沒)更新/.test(document.getElementById('status').textContent), {timeout: 10000});
    t.check('殼的按鈕跑 textures.js', /已更新：image \d+/.test(await t.page.$eval('#status', e => e.textContent)), await t.page.$eval('#status', e => e.textContent));
    t.eq('更新後廣播 textures.json', (await heard)?.file, 'textures.json');
    t.check('重產結果跟 commit 的一樣', fs.readFileSync('./public/assets/json/textures.json', 'utf8') === before);

    // dev server 監看 textures/：新增／刪除圖自動重產並廣播
    const NEW = './public/assets/textures/others/__watch_test.png';
    const listen = () => t.page.evaluate(() => new Promise(res => {
        const c = new BroadcastChannel('tools');
        c.onmessage = (e) => res(e.data);
        setTimeout(() => res(null), 10000);
    }));
    // 角色分頁的 icon 指向這張圖：清單重載完要自己重畫，不用切角色警告才消失
    await t.page.evaluate(async () => {
        const T = window.__tools, opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const proj = await dir(opfs, 'game'), json = await dir(proj, 'public', 'assets', 'json');
        await dir(proj, 'public', 'assets', 'textures');
        await dir(proj, 'images');
        const write = async (name, data) => {const w = await (await json.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        await write('item.json', '{}');
        await write('role.json', JSON.stringify({r1: {kind: 'npc', icon: '__watch_test'}}, null, 2));
        await T.setProject(proj);
        T.show('role');
    });
    await t.page.waitForFunction(() => window.__tools.S.frames.role?.contentWindow.__re?.S.data.r1, {timeout: 10000});
    await t.page.evaluate(() => {
        const re = window.__tools.S.frames.role.contentWindow.__re;
        re.S.sel = 'r1';
        re.S.view = 'form';
        re.render();
    });
    // 選圖器：maps 分頁只在 {maps:true}（場景分頁）出現；maps 圖照樣認得（畫得出來），check() 提醒遊戲平常不預載
    const pk = await t.page.evaluate(async () => {
        const w = window.__tools.S.frames.role.contentWindow;
        const IC = await new w.Function('return import("/tools/common/icons.js")')();
        const tabs = async (opt) => {
            const p = IC.pickIcon('well_01', opt);
            const dlg = w.document.getElementById('dlgIcon');
            const r = {tabs: [...dlg.querySelectorAll('.tabs button')].map(b => b.textContent), on: dlg.querySelector('.tabs button.on')?.textContent,
                       cells: [...dlg.querySelectorAll('.body .imgCell')].map(c => c.textContent)};
            dlg.close('cancel');
            await p;
            return r;
        };
        return {plain: await tabs({}), maps: await tabs({maps: true}), kind: IC.resolve('well_01').kind, sheet: IC.resolve('terrain_tiles_v2:3').kind, check: IC.check('well_01')};
    });
    t.check('一般選圖器沒有 maps 分頁、停在別的分頁', !pk.plain.tabs.includes('maps') && pk.plain.on !== 'maps', JSON.stringify(pk.plain));
    t.check('{maps:true}：有 maps 分頁、現在的圖在 maps 就停在那（buildings 資料夾）', pk.maps.tabs.includes('maps') && pk.maps.on === 'maps' && pk.maps.cells.includes('well_01'), JSON.stringify(pk.maps));
    t.eq('maps 圖認得：單張圖／tileset 格子', `${pk.kind}/${pk.sheet}`, 'image/sheet');
    t.check('check()：maps 圖提醒遊戲平常不預載', /textures\/maps\//.test(pk.check), pk.check);

    const iconWarn = (want) => t.page.waitForFunction((want) => {
        const warns = window.__tools.S.frames.role.contentWindow.document.querySelector('.warns');
        return !!warns?.textContent.includes('「__watch_test」') === want;
    }, {timeout: 5000}, want).then(() => true, () => false);
    t.check('清單沒有的圖：角色分頁有警告', await iconWarn(true));
    try
    {
        let h = listen();
        fs.copyFileSync('./public/assets/textures/icons/icons.png', NEW);
        t.eq('新增圖自動廣播', (await h)?.file, 'textures.json');
        t.check('新圖進清單', '__watch_test' in JSON.parse(fs.readFileSync('./public/assets/json/textures.json', 'utf8')).image);
        t.check('清單重載完：角色分頁的警告自己消失', await iconWarn(false));
        h = listen();
        fs.rmSync(NEW);
        t.eq('刪除圖自動廣播', (await h)?.file, 'textures.json');
        t.check('圖刪掉：角色分頁的警告自己回來', await iconWarn(true));
    }
    finally {if (fs.existsSync(NEW)) fs.rmSync(NEW);}
    t.check('刪掉後清單復原', fs.readFileSync('./public/assets/json/textures.json', 'utf8') === before);
});
