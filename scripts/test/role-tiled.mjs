// 角色 → Tiled 三件組（tools/role/roletiled.js）：縮圖框規則、存檔產生、地圖遷移、框變了挪物件、改名、刪除、改成玩家；OPFS 當假專案
import {run} from './harness.mjs'

run('role-tiled', async t => {
    await t.page.goto(new URL('tools/role/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__re && Object.keys(window.__re.S.ext.items).length);

    const r = await t.page.evaluate(async () => {
        const re = window.__re, S = re.S, RT = re.RT, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const {placeOf} = await import('/src/data/mapcheck.js');
        const {resolveObject} = await import('/src/data/navgrid.js');
        const save = async (fn, ...answers) => {
            let done = false;
            const p = fn().finally(() => {done = true;}), seen = [];
            while (!done)
            {
                for (const id of ['dlgAsk', 'dlgWarn']) if ($(id)?.open) {seen.push($(id).textContent); $(id).close(answers.shift() ?? 'ok');}
                await sleep(20);
            }
            await p;
            return seen;
        };

        // 框規則
        const F = (L, T, R, B) => JSON.stringify(RT.frameOf({L, T, R, B}));
        out.frame = [F(-10, -50, 12, 14), F(-24, -50, 12, 14), F(-25, -50, 12, 14), F(-56, -50, 12, 14), F(-57, -50, 12, 14), F(-10, -50, 30, 24), F(-10, -50, 30, 25)];

        const orig = await (await fetch('/assets/json/role.json')).text();
        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const read = async (path) => {
            const segs = path.split('/');
            let d = await dir(opfs, 'game', 'public', 'assets');
            for (const s of segs.slice(0, -1)) d = await d.getDirectoryHandle(s);
            return (await (await d.getFileHandle(segs.at(-1))).getFile()).text();
        };
        const exists = (path) => read(path).then(() => true, () => false);
        const proj = await dir(opfs, 'game');
        const assets = await dir(proj, 'public', 'assets');
        await write(await dir(assets, 'json'), 'role.json', orig);
        // 舊 template（左下格中心規則）＋點物件＋自己寫 id 的
        await write(await dir(assets, 'templates', 'animals'), 'wolf.tj', JSON.stringify({object: {gid: 1, height: 64, id: 1, name: '', properties: [{name: 'id', type: 'string', value: 'wolf'}], rotation: 0, type: 'npc', visible: true, width: 64}, tileset: {firstgid: 1, source: '../../tilesets/animals.tsj'}, type: 'template'}));
        const objs = [
            {id: 1, template: '../../templates/animals/wolf.tj', x: 320, y: 480},
            {height: 0, id: 2, name: '', point: true, properties: [{name: 'id', type: 'string', value: 'bandit-1'}, {name: 'respawn', type: 'int', value: 5}], rotation: 0, type: 'npc', visible: true, width: 0, x: 400, y: 432},
            {id: 3, name: 'door', type: 'port', x: 0, y: 0, width: 32, height: 32},
        ];
        await write(await dir(assets, 'maps', 'm'), 'tst.json', JSON.stringify({width: 40, height: 40, tilewidth: 32, tileheight: 32, nextobjectid: 4, layers: [{type: 'objectgroup', name: 'roles', objects: objs}]}));
        const mapObjs = async () => JSON.parse(await read('maps/m/tst.json')).layers[0].objects;
        const tplData = {};
        const anchorOf = async (o, rid) => {
            const p = o.template && (o.template.startsWith('../../') ? o.template.slice(6) : o.template);
            const tpl = p ? (tplData[p] ??= JSON.parse(await read(p))) : null;
            return placeOf(resolveObject(o, tpl), 32, 32, S.data[rid]).root;
        };
        const before = [await anchorOf(objs[0], 'wolf'), await anchorOf(objs[1], 'bandit-1')];

        await re.setAssets(proj);
        await re.IC.ready;

        // 全部重產
        const ids = Object.keys(S.data).filter(id => RT.hasTiled(S.data[id]));
        await save(() => re.regenTiled(ids), 'save');
        const disk = JSON.parse(await read('json/role.json'));
        const aligned = (th) => th && (th.x + 16) % 32 === 0 && (th.y + th.h - 16) % 32 === 0 && th.x <= -16 && th.y <= -16 && th.x + th.w >= 16 && th.y + th.h >= 16;
        out.thumbs = [ids.every(id => aligned(disk[id].thumb)), ids.filter(id => !aligned(disk[id].thumb)).join(','),
                      Object.keys(disk).filter(id => disk[id].kind === 'player').every(id => !disk[id].thumb)];
        const tsj = JSON.parse(await read('tilesets/roles.tsj'));
        const kt = JSON.parse(await read('templates/roles/karen.tj'));
        const kTile = tsj.tiles.find(x => x.image === '../textures/roles/thumbs/role-karen.png');
        out.files = [tsj.tiles.length === ids.length, tsj.name, !!kTile, await exists('textures/roles/thumbs/role-karen.png'), !await exists('templates/roles/mary.tj'),
                     kt.object.type, kt.object.properties[0].value, kt.object.gid === kTile.id + 1, kt.object.width === disk.karen.thumb.w, kt.object.height === disk.karen.thumb.h,
                     kt.tileset.source];
        // 縮圖大小＝thumb
        const img = await createImageBitmap(await (await (await (await dir(assets, 'textures', 'roles', 'thumbs')).getFileHandle('role-karen.png')).getFile()));
        out.png = [img.width === disk.karen.thumb.w, img.height === disk.karen.thumb.h];

        // 遷移：錨點不動
        const mg = await RT.migrate(S.assets.dir, S.data);
        const after = await mapObjs();
        out.migrate = [mg.n, mg.skip.length, after[0].template, after[1].template, JSON.stringify(after[1].properties), after[1].point, after[2].type,
                       JSON.stringify(await anchorOf(after[0], 'wolf')) === JSON.stringify(before[0]), JSON.stringify(await anchorOf(after[1], 'bandit-1')) === JSON.stringify(before[1])];
        const again = await RT.migrate(S.assets.dir, S.data);
        out.migrateAgain = again.n;

        // 框的左／下變了：地圖物件反向挪，錨點不動
        const wt = S.data.wolf.thumb, old = {...wt, x: wt.x + 32, w: wt.w - 32, h: wt.h - 32};
        S.data.wolf.thumb = old;
        const a0 = await anchorOf((await mapObjs())[0], 'wolf');
        S.data.wolf.thumb = wt;
        const moved = await RT.shiftMaps(S.assets.dir, 'wolf', old, wt);
        out.shift = [moved.join(','), JSON.stringify(await anchorOf((await mapObjs())[0], 'wolf')) === JSON.stringify(a0) ? 'same' : 'moved'];
        // 補回去：同樣框不挪
        out.noShift = (await RT.shiftMaps(S.assets.dir, 'wolf', wt, {...wt, w: wt.w + 40, y: wt.y - 20, h: wt.h + 20})).length;

        // 改名：template 檔名＋地圖路徑＋id、png、tsj 那格（tile id 不換）
        const bt = tsj.tiles.find(x => x.image.endsWith('role-bandit-1.png')).id;
        await save(() => re.rename('bandit-1', 'bandit-x'), 'ok', 'save');
        const tsj2 = JSON.parse(await read('tilesets/roles.tsj'));
        out.rename = [await exists('templates/roles/bandit-x.tj'), !await exists('templates/roles/bandit-1.tj'), (await mapObjs())[1].template,
                      JSON.parse(await read('templates/roles/bandit-x.tj')).object.properties.find(p => p.name === 'id').value,
                      await exists('textures/roles/thumbs/role-bandit-x.png'), !await exists('textures/roles/thumbs/role-bandit-1.png'),
                      tsj2.tiles.find(x => x.image.endsWith('role-bandit-x.png'))?.id === bt, tsj2.tiles.length === ids.length];

        // 刪除：地圖在用擋；沒在用＝存檔時三件組一起刪
        const seen = await save(() => re.remove('bandit-x'), 'ok');
        out.delBlock = [!!S.data['bandit-x'], seen.some(s => s.includes('不能刪'))];
        await save(() => re.remove('bandit-2'), 'ok');
        await save(() => re.save(), 'save');
        out.del = [!S.data['bandit-2'], !await exists('templates/roles/bandit-2.tj'), !await exists('textures/roles/thumbs/role-bandit-2.png'),
                   !JSON.parse(await read('tilesets/roles.tsj')).tiles.some(x => x.image.endsWith('role-bandit-2.png'))];

        // 改成玩家：地圖在用擋存檔；沒在用拿掉三件組＋thumb
        re.commit(() => {S.data.wolf.kind = 'player';});
        await save(() => re.save(), 'save');
        out.playerBlock = [JSON.parse(await read('json/role.json')).wolf.kind, await exists('templates/roles/wolf.tj')];
        re.commit(() => {S.data.wolf.kind = 'animal'; S.data.horse.kind = 'player';});
        await save(() => re.save(), 'save');
        out.player = [!await exists('templates/roles/horse.tj'), !JSON.parse(await read('json/role.json')).horse.thumb];
        re.commit(() => {S.data.horse.kind = 'animal';});
        await save(() => re.save(), 'save');
        out.back = [await exists('templates/roles/horse.tj'), !!JSON.parse(await read('json/role.json')).horse.thumb];
        return out;
    });

    t.eq('框：左超出 ≤8 裁掉、>8 擴一格、滿一格＋8 擴一格、+9 擴兩格；下同；右上照內容', JSON.stringify(r.frame), JSON.stringify([
        '{"x":-16,"y":-50,"w":32,"h":66}', '{"x":-16,"y":-50,"w":32,"h":66}', '{"x":-48,"y":-50,"w":64,"h":66}', '{"x":-48,"y":-50,"w":64,"h":66}',
        '{"x":-80,"y":-50,"w":96,"h":66}', '{"x":-16,"y":-50,"w":46,"h":66}', '{"x":-16,"y":-50,"w":46,"h":98}']));
    t.eq('全部重產：每個非玩家都有對齊格線的 thumb、玩家沒有', JSON.stringify(r.thumbs), JSON.stringify([true, '', true]));
    t.eq('三件組：tsj 一人一格、png、template（npc＋id、gid、寬高＝thumb），玩家沒有', JSON.stringify(r.files),
        JSON.stringify([true, 'roles', true, true, true, 'npc', 'karen', true, true, true, '../../tilesets/roles.tsj']));
    t.eq('縮圖 png 大小＝thumb', JSON.stringify(r.png), JSON.stringify([true, true]));
    t.eq('遷移：舊 template／點物件換新 template、其他屬性留著、錨點不動、門不動', JSON.stringify(r.migrate),
        JSON.stringify([2, 0, '../../templates/roles/wolf.tj', '../../templates/roles/bandit-1.tj', '[{"name":"respawn","type":"int","value":5}]', undefined, 'port', true, true]));
    t.eq('遷移第二次沒事做', r.migrateAgain, 0);
    t.eq('框左／下變了：地圖物件挪、錨點不動', JSON.stringify(r.shift), JSON.stringify(['maps/m/tst.json', 'same']));
    t.eq('只有右／上變：不挪', r.noShift, 0);
    t.eq('改名：template／地圖路徑／id／png／tsj 那格都跟著、tile id 不換', JSON.stringify(r.rename),
        JSON.stringify([true, true, '../../templates/roles/bandit-x.tj', 'bandit-x', true, true, true, true]));
    t.eq('刪除：地圖在用擋', JSON.stringify(r.delBlock), JSON.stringify([true, true]));
    t.eq('刪除：沒在用＝存檔時三件組一起刪', JSON.stringify(r.del), JSON.stringify([true, true, true, true]));
    t.eq('改成玩家：地圖在用擋存檔', JSON.stringify(r.playerBlock), JSON.stringify(['animal', true]));
    t.eq('改成玩家：沒在用拿掉三件組＋thumb', JSON.stringify(r.player), JSON.stringify([true, true]));
    t.eq('改回來：重產', JSON.stringify(r.back), JSON.stringify([true, true]));
});
