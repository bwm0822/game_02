// 湖泊／河流（Tiled 圖塊畫的水＋type water 設定物件，docs/fishing.md「湖泊／河流」）：規則、範本覆寫、補魚、填平、斷開、引水、挖通、蓋橋、存讀、大湖效能；node scripts/test/water.mjs
// 地圖用攔截的：m_04x06.json 換成有 兩個湖＋沒設定的水＋流到上邊界的河＋600 格大湖
import fs from 'fs'
import {run} from './harness.mjs'
import {buildGrid, findPath} from '../../src/data/navgrid.js'
import {waterDef, assignLakes, waterTiles, waterIssues, checkWaters, shareCount, rollFish, restock} from '../../src/data/waterdata.js'

const A = new URL('../../public/assets/', import.meta.url);
const json = f => JSON.parse(fs.readFileSync(new URL(f, A), 'utf8'));
const waters = json('json/water.json'), items = json('json/item.json');
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;

// rects＝[[x, y, w, h],…]、objs＝[{tx, ty, props}]
// bridges＝[[x, y, 圖塊 id],…]（bridge_wood，疊在水上面的圖層）；decor＝[[x, y, terrain_tiles_v2 圖塊 id],…]（水跟橋中間的圖層）；dbl＝再疊一層水的格子
function testMap(rects, objs, bridges = [], decor = [], dbl = [])
{
    const d = json('maps/m/m_04x06.json');
    const gid = d.tilesets.find(t => t.source.endsWith('terrain_tiles_v2.tsj')).firstgid + 153;
    const buf = Buffer.alloc(d.width * d.height * 4);
    for (const [x0, y0, w, h] of rects) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) buf.writeUInt32LE(gid, (y * d.width + x) * 4);
    d.layers.find(l => l.name === 'water').data = buf.toString('base64');
    const bg = Math.max(...d.tilesets.map(t => t.firstgid)) + 10000, deck = Buffer.alloc(buf.length);
    d.tilesets.push({firstgid: bg, source: '../../tilesets/bridge_wood.tsj'});
    for (const [x, y, id, flip = 0] of bridges) deck.writeUInt32LE((bg + id + flip) >>> 0, (y * d.width + x) * 4);
    const wi = d.layers.findIndex(l => l.name === 'water');
    d.layers.splice(wi + 1, 0, {...d.layers[wi], id: 99, name: 'bridge', data: deck.toString('base64')});
    const extra = (name, id, cells) => {
        const b = Buffer.alloc(buf.length);
        for (const [x, y, tid] of cells) b.writeUInt32LE(gid - 153 + tid, (y * d.width + x) * 4);
        return {...d.layers[wi], id, name, data: b.toString('base64')};
    };
    d.layers.splice(wi + 1, 0, extra('water2', 97, dbl.map(([x, y]) => [x, y, 153])), extra('decor', 98, decor));
    d.layers.find(l => l.name === 'obj').objects = objs.map(({tx, ty, props}, i) => ({id: 101 + i, name: '', type: 'water', point: true, x: tx*32 + 16, y: ty*32 + 16, width: 0, height: 0, rotation: 0, visible: true,
        properties: Object.entries(props).map(([name, value]) => ({name, value, type: {number: 'int', boolean: 'bool', string: 'string'}[typeof value]}))}));
    return d;
}

const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player, P = gs._pools;
    const at = (x, y) => map.tileToWorld(x, y);
    const cell = (x, y) => d.objs().find(g => g.usage === 'pool' && map.worldToTile(g.x, g.y + 16).join() === x + ',' + y);
    const stand = (x, y) => {pl.removeWeight(); const p = at(x, y); pl.x = p.x; pl.y = p.y; pl.addWeight(); pl.updateDepth();};
    const acts = (c) => Object.keys(c._acts).filter(k => c._acts[k] !== d.GM.HIDE).sort().join();
    const take = (p, n) => {for(let i = 0; i < n; i++) {p.water.remove(p.water.fish[0]);} p.update();};
    const dig = (x, y) => {const p = at(x, y); return map.addRuntime('pool', p.x, p.y - 16, {prefab:'pool-dug'});};
    const wait = ms => new Promise(r => setTimeout(r, ms));`;

run('湖泊', async t => {
    // ---- 規則（純函式）----
    t.eq('設定：Tiled 蓋掉範本、0／沒寫＝照範本', JSON.stringify(waterDef({water: 'a', count: 20, respawn: 0, bury: true}, {a: {fish: [], count: 8, respawn: 60, bury: false}})), JSON.stringify({fish: [], count: 20, respawn: 60, bury: true}));
    t.eq('設定：範本能填，Tiled 可以改成不能', waterDef({water: 'a', bury: false}, {a: {bury: true}}).bury, false);
    const as = assignLakes(['0,0', '1,0', '5,5'], [{id: 1, tx: 1, ty: 0, props: {water: 'a'}}, {id: 2, tx: 0, ty: 0, props: {water: 'a'}}, {id: 3, tx: 9, ty: 9, props: {water: 'a'}}, {id: 4, tx: 5, ty: 5, props: {water: 'nope'}}], {a: {}});
    t.eq('歸屬：第一個設定算、沒設定的不歸誰', JSON.stringify(as.lakeOf), '{"0,0":1,"1,0":1}');
    t.eq('檢查：重複、不在水上、範本不存在', as.issues.map(i => `${i.id}${i.level}`).join(), '2warn,3warn,4error');
    t.eq('總條數照格數分', [shareCount(8, [6, 2]), shareCount(3, [1, 1]), shareCount(9, [2, 2]), shareCount(5, [])].map(a => a.join('/')).join(' '), '6/2 1/1 2/2 ');
    t.eq('補魚：共用一個倒數，每輪一條、滿了停', JSON.stringify(restock(1, 3, 0, 500, 100, () => 'f')), '{"born":["f","f"]}');
    t.eq('補魚：還沒到', JSON.stringify(restock(1, 5, 0, 250, 100, () => 'f')), '{"born":["f","f"],"at":200}');
    t.eq('補魚：這個時段沒魚＝等下一輪', JSON.stringify(restock(0, 1, 0, 250, 100, () => null)), '{"born":[],"at":200}');
    const day = new Set(), night = new Set();
    for (let i = 0; i < 300; i++) {day.add(rollFish(waters.lake.fish, 12*60)); night.add(rollFish(waters.lake.fish, 1440 + 22*60));}
    t.eq('晚上的鯰魚白天不出現', [!day.has('fish_catfish'), day.size, night.size].join(), 'true,2,3');
    t.eq('water.json 沒問題', checkWaters(waters, items).join(), '');
    t.check('water.json 打錯魚會報', checkWaters({a: {fish: [{id: 'nope'}]}}, items).length === 1);
    const ts = [json('tilesets/terrain_tiles_v2.tsj')], lay = (...data) => ({type: 'tilelayer', data});
    const m = {width: 4, height: 1, tilewidth: 32, tileheight: 32, tilesets: [{firstgid: 1}], layers: [lay(52, 52, 0, 52), lay(0, 154, 154, 154), lay(0, 0, 0, 52)]};
    t.eq('水格：上面疊了地面也還是水；底下有沒有地面', JSON.stringify(waterTiles(m, ts)), '{"1,0":true,"2,0":false,"3,0":true}');
    const bts = [...ts, json('tilesets/bridge_wood.tsj')], bm = {...m, tilesets: [{firstgid: 1}, {firstgid: 1000}], layers: [lay(52, 52, 52, 52), lay(154, 154, 154, 0), lay(0, 1004, 0, 1004)]};
    t.eq('橋底下還是水、陸地上的橋不是水', Object.keys(waterTiles(bm, bts)).join(' '), '0,0 1,0 2,0');
    const dts = [{tiles: [{id: 0, properties: [{name: 'water', value: true}, {name: 'weight', value: 0}]}, {id: 1, properties: [{name: 'weight', value: 1}]}, {id: 2, properties: [{name: 'till', value: true}]}, {id: 3, properties: [{name: 'bridge', value: true}]}]}];
    const dm = {...m, layers: [lay(3, 3, 3, 3), lay(1, 1, 1, 1), lay(2, 3, 4, 1)]};
    t.eq('水上疊裝飾、地面、又一層水：都還是水', Object.values(waterTiles(dm, dts)).join(), 'true,true,true,true');
    t.eq('NPC 路網：裝飾的 weight 不算，只有橋走得過', buildGrid(dm, dts, [])[0].join(), '0,0,2,0');
    t.eq('地面塗在水上＝警告（裝飾、橋不會）', waterIssues({map: dm, tilesets: dts, objs: []}, waters).map(i => i.msg.split('，')[0]).join('|'), '1 格地面塗在水上（如 1,0）');
    t.eq('NPC 路網：橋走得過、水是牆', buildGrid(bm, bts, [])[0].join(), '0,2,0,2');
    t.check('底下沒地面＝警告', waterIssues({map: m, tilesets: ts, objs: []}, waters).some(i => /沒有地面/.test(i.msg)));

    // ---- 遊戲 ----
    // A 湖（10,10 6×3，8 條、能填）、B 湖（20,10 4×3，4 條、不能填）、沒設定的水（30,10 3×2）、河（40,0 3×8 到上邊界）、大湖（60,60 30×20）
    const big = testMap([[10, 10, 6, 3], [20, 10, 4, 3], [30, 10, 3, 2], [40, 0, 3, 8], [60, 60, 30, 20]], [
        {tx: 11, ty: 11, props: {water: 'lake', bury: true}},
        {tx: 21, ty: 11, props: {water: 'river', count: 4, respawn: 100}},
        {tx: 41, ty: 3, props: {water: 'river'}},
        {tx: 70, ty: 70, props: {water: 'lake', count: 30}},
    ], [[39, 5, 4], [40, 5, 4], [41, 5, 7], [42, 5, 4], [43, 5, 4], [41, 6, 5], [41, 7, 5], [41, 4, 5, 0x80000000]], [[31, 10, 52], [41, 1, 52], [41, 5, 52]], [[32, 10]]);
    await t.page.setRequestInterception(true);
    t.page.on('request', r => (/maps\/m\/m_04x06\.json/.test(r.url()) ? r.respond({status: 200, contentType: 'application/json', body: JSON.stringify(big)}) : r.continue()));
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);
    const has = id => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
    await t.newGame();
    await t.gotoMap('m/m_04x06');

    t.eq('同一層的五片水各自一池、照設定放魚', await ev(`return [cell(10,10), cell(20,10), cell(30,10), cell(40,0), cell(60,60)].map(c => c.pool.count + '/' + c.pool.cap).join(' ');`), '8/18 4/12 0/6 5/24 30/600');
    t.eq('水擋路、不擋視線、底下的地還在', await ev(`return [map.isStandable(at(11, 11)), map.isBlocked(11, 11), map.getWeight(at(11, 11)), map.tillGrid[11][11]].join();`), 'false,false,0,true');
    t.eq('能填的湖：有填平、沒有放魚', await ev(`return acts(cell(10,10));`), 'bridge,bury,fill,fish,observe');
    t.eq('不能填的湖：沒有填平', await ev(`return acts(cell(20,10));`), 'bridge,fill,fish,observe');
    t.eq('沒設定的水：沒魚、不能填，能裝水蓋橋', await ev(`return acts(cell(30,10));`), 'bridge,fill,fish,observe');
    await t.give('fishing_rod', 1);
    t.eq('沒設定的水：釣魚只提示', await ev(`await cell(30,10).aEmit('fish', pl); return pl.sta;`), 'idle');
    t.eq('河流到地圖邊不畫岸', await ev(`const k = cell(41, 0).pool._masks; return [k['41,0'], k['40,0']].join();`), '0,8');

    // ---- Tiled 畫的橋（河上一條橫橋＋往南北的岔路）----
    t.eq('橋不切開河：還是一池、那格還是水', await ev(`return [cell(40,0).pool === cell(40,7).pool, cell(40,0).pool.cap, !!cell(41,5)].join();`), 'true,24,true');
    t.eq('橋走得過去、旁邊的水不行', await ev(`return [40,41,42].map(x => map.isStandable(at(x,5))).concat(map.isStandable(at(40,4)), cell(41,5).walkOver).join();`), 'true,true,true,false,true');
    t.eq('橋只能觀察：不能拆、填、裝水、釣魚', await ev(`return [acts(cell(41,5)), await cell(41,5).unbridge(pl), await cell(41,5).bury(pl)].join();`), 'observe,false,false');
    t.eq('橋面用圖塊的圖（翻轉也照著），圖層上的圖塊拿掉', await ev(`const im = (x, y) => gs.children.list.find(i => i.type === 'Image' && i.texture.key === 'bridge_wood' && i.x === at(x,y).x && i.y === at(x,y).y);
        return [im(41,5).frame.name, im(41,4).flipX, im(39,5) === undefined, map.map.getTileAt(41, 5, false, 'bridge') === null, map.map.getTileAt(39, 5, false, 'bridge')?.index > 0].join();`), '7,true,true,true,true');
    t.eq('從西岸走到東岸＝過橋', await ev(`stand(39, 5); const p = map.getPath(pl.pos, [at(43, 5)]); return p.pts.map(q => map.worldToTile(q.x, q.y)).filter(([x]) => x >= 40 && x <= 42).map(q => q.join()).join(' ');`), '40,5 41,5 42,5');
    if (process.env.SHOT) {await ev(`gs.cameras.main.stopFollow(); gs.cameras.main.centerOn(41*32, 6*32); await wait(500);`); await t.page.screenshot({path: process.env.SHOT.replace('.png', '-bridge.png')});}

    // ---- 水上的裝飾圖塊 ----
    await ev(`gs._decorAt = (x, y) => gs.children.list.filter(i => i.type === 'Image' && i.depth === 0.55 && i.x === at(x,y).x && i.y === at(x,y).y);`);
    t.eq('有裝飾的格子還是水：同一池、走不過去、動作照舊', await ev(`const c = cell(31,10); return [c.pool.cap, map.isStandable(at(31,10)), acts(c)].join();`), '6,false,bridge,fill,fish,observe');
    t.eq('裝飾由水格畫（魚影上、橋面下），圖層上的圖塊拿掉', await ev(`const i = gs._decorAt(31,10); return [i.length, i[0].texture.key, i[0].frame.name, map.map.getTileAt(31, 10, false, 'decor') === null].join();`), '1,terrain_tiles_v2,52,true');
    t.eq('浮標可以落在裝飾上', await ev(`return cell(31,10).inWater(at(31,10));`), true);
    t.eq('Tiled 的橋蓋在裝飾上：還是走得過去', await ev(`return [gs._decorAt(41,5).length, map.isStandable(at(41,5))].join();`), '1,true');
    t.eq('填平：裝飾一起不見、走得過去', await ev(`cell(31,10)._remove(); return [gs._decorAt(31,10).length, map.isStandable(at(31,10))].join();`), '0,true');
    t.eq('同一格疊兩層水：兩層都拿掉、填掉就是地', await ev(`const on = ['water', 'water2'].map(l => map.map.getTileAt(32, 10, false, l) === null); cell(32,10)._remove(); return [...on, map.isStandable(at(32,10))].join();`), 'true,true,true');

    // ---- 補魚（整片共用倒數）----
    await ev(`take(cell(20,10).pool, 3);`);
    t.eq('釣走 3 條', await ev(`return cell(20,10).pool.count;`), 1);
    await t.eval(d => d.TimeSystem.inc(100));
    t.eq('一個週期只補 1 條', await ev(`return cell(20,10).pool.count;`), 2);

    // ---- 填平、斷開 ----
    await t.give('shovel', 1);
    await ev(`stand(13, 9); take(cell(10,10).pool, 8);`);
    t.eq('填一格：變陸地、可以再挖', await ev(`const r = await cell(13,10).bury(pl); return [r, map.isStandable(at(13,10)), map.canDig(at(13,10)), cell(10,10).pool.cap].join();`), 'true,true,true,17');
    t.eq('不能填的湖填不掉', await ev(`stand(20, 9); return await cell(20,10).bury(pl);`), false);
    await ev(`for(const y of [11, 12]) {stand(13, y - 1); await cell(13, y).bury(pl);}`);
    t.eq('填成兩半：8 條照格數分（9 格：6 格）', await ev(`return [cell(10,10), cell(15,10)].map(c => Object.values(c.pool.lakes).join() + '/' + c.pool.cap).join(' ');`), '5/9 3/6');
    await t.eval(d => d.TimeSystem.inc(120 * 9));
    t.eq('兩半各自補滿', await ev(`return [cell(10,10), cell(15,10)].map(c => c.pool.count).join();`), '5,3');

    // ---- 引水、挖通 ----
    await t.give('raw_fish', 2);
    await ev(`dig(17, 11);`);
    t.eq('旁邊自己挖的池：能放魚', await ev(`return [await cell(17,11).sow(pl, 'raw_fish'), acts(cell(17,11)).includes('stock')].join();`), 'true,true');
    await ev(`dig(16, 11);`);
    t.eq('接到湖：併進去、魚游進來、湖的上限不變、不能再放魚', await ev(`const p = cell(17,11).pool; return [p === cell(15,11).pool, p.count, Object.values(p.lakes).join(), await cell(17,11).sow(pl, 'raw_fish')].join();`), 'true,4,3,false');
    await ev(`dig(18, 11); dig(19, 11);`);
    t.eq('挖通兩個湖：一池、各有各的上限', await ev(`const p = cell(15,11).pool; return [p === cell(20,11).pool, Object.values(p.lakes).join('+')].join();`), 'true,3+4');
    t.eq('能不能填照原本的湖；自己挖的隨時能填', await ev(`const f = c => acts(c).includes('bury'); return [f(cell(15,10)), f(cell(20,10)), f(cell(18,11))].join();`), 'true,false,true');
    await t.eval(d => d.TimeSystem.inc(100 * 5));
    t.eq('兩邊各補各的：3＋4＋玩家的 1', await ev(`return cell(15,11).pool.count;`), 8);

    // ---- 蓋橋、存讀 ----
    await t.give('plank', 1);
    t.eq('湖上蓋橋', await ev(`stand(21, 9); return [await cell(21,10).bridge(pl), map.isStandable(at(21,10))].join();`), 'true,true');
    await ev(`take(cell(40,0).pool, 2);`);
    await t.gotoMap('m_04x05/house-02');
    await t.eval(d => d.TimeSystem.inc(60));
    await t.gotoMap('m/m_04x06');
    await t.waitFor(d => !d.game.scene.getScene('GameScene')._pools._hold, {what: '分池'});
    t.eq('離開再回來：填掉的還是地、兩半、橋還在、魚沒變', await ev(`return [!!cell(13,11), map.isStandable(at(13,10)), cell(21,10).walkOver, cell(10,10).pool.count, cell(15,11).pool.count].join();`), 'false,true,true,5,8');
    t.eq('離開再回來：Tiled 的橋還在、不寫進存檔', await ev(`gs.save(); return [cell(41,5).walkOver, acts(cell(41,5)), !!d.Record.game.scenes['m/m_04x06']._water.cells['41,5']?.bridge, !!d.Record.game.scenes['m/m_04x06']._water.cells['21,10']?.bridge].join();`), 'true,observe,false,true');
    t.eq('離開時河補了 1 條（60 分一條）', await ev(`return cell(40,0).pool.count;`), 4);
    t.eq('存檔：湖的水不重複存進 runtime', await ev(`gs.save(); return d.Record.game.scenes['m/m_04x06'].runtime.filter(r => r.type === 'pool').length;`), 4);
    await ev(`stand(18, 10); await cell(18,11).bury(pl);`);
    t.eq('填掉水道：又是兩片', await ev(`return cell(15,11).pool !== cell(20,11).pool;`), true);

    if (process.env.SHOT) {await ev(`gs.cameras.main.stopFollow(); gs.cameras.main.centerOn(17*32, 11*32); await wait(500);`); await t.page.screenshot({path: process.env.SHOT});}

    // ---- 大湖 ----
    const perf = await ev(`stand(59, 70); const t0 = performance.now(); const path = pl.showPath?.({ep: at(75,70), ent: cell(75,70)}); const t1 = performance.now();
        P._mark(); const p = cell(60,60).pool; p.sig = ''; P.list; const t2 = performance.now();
        const c = cell(75,70).getPts(pl); pl.hidePath?.();
        return {click: t1 - t0, rebuild: t2 - t1, pts: c.length, count: cell(60,60).pool.count};`);
    console.log(`    點湖心找路 ${perf.click.toFixed(0)}ms、600 格重新分池 ${perf.rebuild.toFixed(0)}ms`);
    t.check('大湖：點湖心有岸邊可走、重建後魚還在', perf.pts > 0 && perf.pts <= 8 && perf.count === 30, JSON.stringify(perf));
    t.check('大湖：找路 < 150ms、重新分池 < 400ms', perf.click < 150 && perf.rebuild < 400, JSON.stringify(perf));
    const fps = await ev(`gs.cameras.main.stopFollow(); const run = async (x, y) => {gs.cameras.main.centerOn(x*32, y*32); await wait(300); let n = 0; const f = () => n++; gs.events.on('update', f); const t = performance.now(); await wait(2000); gs.events.off('update', f); return n / (performance.now() - t) * 1000;};
        return [await run(75, 70), await run(30, 80)];`);
    console.log(`    每秒畫面：湖上 ${fps[0].toFixed(0)}、空地 ${fps[1].toFixed(0)}（無頭軟體繪圖）`);
});
