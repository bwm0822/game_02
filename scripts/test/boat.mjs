// 船（docs/boat.md）：上下船、水面尋路、橋擋船可當碼頭、放置／收回、配方、船上釣魚／戰鬥、打不到就退、跨地圖水路、存讀、地圖檢查；node scripts/test/boat.mjs
// 地圖用攔截的：m_04x06 畫一個湖（10,10 8×6，10～17）＋一條流到上邊界的河（40,0 4×8）；上面的 m_04x05 底邊只接上 x=40,41
import fs from 'fs'
import {run} from './harness.mjs'
import {waterIssues, edgeIssues} from '../../src/data/waterdata.js'
import {adjacentMap, landing} from '../../src/data/edge.js'

const A = new URL('../../public/assets/', import.meta.url);
const json = f => JSON.parse(fs.readFileSync(new URL(f, A), 'utf8'));
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
const prefabs = json('json/prefab.json');

function paint(name, rects, objs = [], bridges = [])
{
    const d = json(`maps/m/${name}.json`);
    const gid = d.tilesets.find(t => t.source.endsWith('terrain_tiles_v2.tsj')).firstgid + 153;
    const buf = Buffer.alloc(d.width * d.height * 4);
    for (const [x0, y0, w, h] of rects) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) buf.writeUInt32LE(gid, (y * d.width + x) * 4);
    const wi = d.layers.findIndex(l => l.name === 'water');
    d.layers[wi].data = buf.toString('base64');
    if (bridges.length)
    {
        const bg = Math.max(...d.tilesets.map(t => t.firstgid)) + 10000, deck = Buffer.alloc(buf.length);
        d.tilesets.push({firstgid: bg, source: '../../tilesets/bridge_wood.tsj'});
        for (const [x, y] of bridges) deck.writeUInt32LE(bg + 4, (y * d.width + x) * 4);
        d.layers.splice(wi + 1, 0, {...d.layers[wi], id: 99, name: 'bridge9', data: deck.toString('base64')});
    }
    if (objs.length) d.layers.find(l => l.name === 'obj').objects = objs;
    return d;
}
const waterObj = (id, tx, ty, water) => ({id, name: '', type: 'water', point: true, x: tx*32 + 16, y: ty*32 + 16, width: 0, height: 0, rotation: 0, visible: true, properties: [{name: 'water', type: 'string', value: water}]});
const boatObj = (id, tx, ty) => ({id, template: '../../templates/prefabs/boat-01.tj', x: tx*32 - 8, y: ty*32 + 32 - 4});

const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player, EN = d.GM.EN;
    const at = (x, y) => map.tileToWorld(x, y), my = () => map.worldToTile(pl.pos.x, pl.pos.y).join();
    const hull = () => pl.carrier.view.shape.list.filter(o => o.visible && /^boat/.test(o.list?.[0]?.texture?.key ?? '')).map(o => o.list[0].texture.key + (o.list[0].flipX ? '<' : '')).join();
    const cell = (x, y) => d.objs().find(g => g.usage === 'pool' && map.worldToTile(g.x, g.y + 16).join() === x + ',' + y);
    const boats = () => d.objs().filter(g => g.usage === 'boat' && !g.rider).map(g => map.worldToTile(g.x, g.y - 16).join()).sort().join(' ');
    const boat = () => d.objs().find(g => g.usage === 'boat');
    const stand = (x, y) => {pl.removeWeight(); const p = at(x, y); pl.x = p.x; pl.y = p.y; pl.addWeight(); pl.updateDepth();};
    const acts = (c) => Object.keys(c._acts).filter(k => c._acts[k] === EN).sort().join();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (ok, ms = 15000) => {for(const t = Date.now(); Date.now() - t < ms; await wait(50)) {if(ok()) {return true;}} return false;};
    const go = async (x, y) => {pl.cmd({pt: at(x, y)}); await until(() => pl.sta === 'idle' && (my() === x + ',' + y), 12000); return my();};
    const path = (x, y) => {const p = pl.getPath(pl.pos, [at(x, y)]); return p?.state > -1 ? p.pts.map(q => map.worldToTile(q.x, q.y).join()).join(' ') : 'none';};`;

run('船', async t => {
    // ---- 純函式 ----
    const W = [{fileName: 'a.json', x: 0, y: 0, width: 160, height: 160}, {fileName: 'b.json', x: 32, y: 160, width: 160, height: 160}];
    t.eq('鄰圖、落腳點：照世界座標平移、內側一格', [adjacentMap(W, W[0], 'b')?.fileName, adjacentMap(W, W[0], 'r') ?? '-', landing(W[0], W[1], 'b', 3, 4).join(), landing(W[1], W[0], 't', 1, 0).join()].join(' '), 'b.json - 2,1 2,3');
    const ts = [{tiles: [{id: 0, properties: [{name: 'water', value: true}]}, {id: 1, properties: [{name: 'bridge', value: true}]}]}];
    const mk = cells => {const data = new Array(25).fill(0); cells.forEach(([x, y]) => {data[y*5 + x] = 1;}); return {map: {width: 5, height: 5, tilewidth: 32, tileheight: 32, tilesets: [{firstgid: 1}], layers: [{type: 'tilelayer', data}]}, tilesets: ts, objs: []};};
    const a = mk([[2, 4], [3, 4], [0, 4]]), b = mk([[1, 1]]);
    t.eq('地圖檢查：邊界的水對面不是水＝警告（角落不算）', (await edgeIssues('a', a, W, async () => b)).map(i => i.msg).join('|'), '1 格水流到「b」，但對面不是水（如 3,4 → 2,1），船划不過去');
    const ob = (x) => ({id: 7, type: 'boat', caps: ['boat'], pf: prefabs['boat-01'], gid: 1, x: x*32 - 8, y: 4*32 + 28, width: 48, height: 42, props: {prefab: 'boat-01'}});
    t.eq('地圖檢查：船不在水上＝警告', [waterIssues({...a, objs: [ob(2)]}, {}), waterIssues({...a, objs: [ob(1)]}, {})].map(l => l.filter(i => i.id).map(i => i.msg).join()).join('|'), '|船不在水上（格 1,4）');

    // ---- 遊戲 ----
    const here = paint('m_04x06', [[10, 10, 8, 6], [40, 0, 4, 8]], [waterObj(101, 12, 12, 'lake'), waterObj(103, 41, 3, 'river'), boatObj(102, 10, 12)], [[14, 10], [14, 11], [14, 12], [14, 13], [14, 14]]);
    const H = json('maps/m/m_04x05.json').height;
    const up = paint('m_04x05', [[40, H - 8, 2, 8]]);
    await t.page.setRequestInterception(true);
    t.page.on('request', r => {
        const m = /maps\/m\/(m_04x0[56])\.json/.exec(r.url());
        return m ? r.respond({status: 200, contentType: 'application/json', body: JSON.stringify(m[1] === 'm_04x06' ? here : up)}) : r.continue();
    });
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);
    const has = id => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
    const shot = async name => {if (process.env.SHOT) {await ev(`gs.cameras.main.stopFollow(); gs.cameras.main.centerOn(pl.pos.x, pl.pos.y); gs.cameras.main.setZoom(2); await wait(400);`); await t.page.screenshot({path: process.env.SHOT.replace('.png', `-${name}.png`)}); await ev(`gs.cameras.main.setZoom(1);`);}};
    await t.newGame();
    await t.gotoMap('m/m_04x06');

    t.eq('Tiled 擺的公用船：對齊格子、只能上船不能收', await ev(`return [boats(), acts(boat()), boat().act].join('|');`), '10,12|observe,sail|sail');
    t.eq('船不會讓水格變成走得進去', await ev(`return [map.getWeight(at(10, 12)), map.isStandable(at(10, 12)), map.waterTaken(10, 12)].join();`), '0,false,true');
    t.eq('停著船的水格不能蓋橋', await ev(`return [cell(10, 12)._acts.bridge, cell(10, 13)._acts.bridge].join();`), 'dis,en');
    await ev(`stand(8, 12);`);
    t.eq('沒上船：水過不去', await ev(`return path(12, 12);`), 'none');
    t.eq('左鍵船＝走過去坐上去', await ev(`pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing); await wait(100); return [my(), boats(), pl.sta, pl.bb.tile.water].join('|');`), '10,12||idle|true');
    t.eq('人在船的 container 裡：後片在身體後面、前片蓋住腳', await ev(`const k = boat().view.shape.list.filter(o => o.visible).map(o => o === pl ? 'player' : o.list?.[0]?.texture?.key); return [k.join(), pl.carrier === boat(), boat().rider === pl, pl.pos.x - at(10, 12).x, pl.pos.y - at(10, 12).y].join('|');`), 'boat-back,player,boat-front|true|true|0|0');
    t.eq('鏡頭跟著世界座標、深度看船', await ev(`const f = gs.cameras.main._follow; return [f.x === pl.pos.x, f.y === pl.pos.y, pl.outerDepth === boat().depth].join();`), 'true,true,true');
    await shot('sail');
    t.eq('船底離水格下緣 4px（停著、坐著、四個方向），人抬高 8px', await ev(`const b = map.map.tileHeight/2;
        const low = boat().view.shape.list.filter(o => /^boat/.test(o.list?.[0]?.texture?.key ?? '')).map(o => -(o.y + (1 - o.list[0].originY)*o.list[0].displayHeight));
        return [low.length, [...new Set(low)].join(), pl.view.y, pl.getShapeRect().bottom < pl.pos.y + b - 4].join('|');`), '8|4|-8|true');
    t.eq('坐在船上：佔的是水面，不進陸地的圖', await ev(`return [map.getWeight(at(10, 12)), map.waterTaken(10, 12)].join();`), '0,true');
    t.eq('船上點水面＝划過去、觀察以外的左鍵讓給划船', await ev(`return [cell(12, 12).act, cell(12, 12).walkOver, await go(12, 12), pl.sailing].join('|');`), '|true|12,12|true');
    t.eq('橋擋船：要繞過最下面那格水', await ev(`const p = path(16, 12).split(' '); return [p.includes('14,15'), p.some(k => /^14,1[0-4]$/.test(k)), p.at(-1)].join();`), 'true,false,16,12');
    t.eq('上岸只能上下左右', await ev(`const p = path(8, 8).split(' '); const i = p.findIndex(k => {const [x, y] = k.split(',').map(Number); return !map.isWater(x, y);}); const [a, b] = [i ? p[i-1] : my(), p[i]].map(k => k.split(',').map(Number)); return Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]);`), 1);
    t.eq('下船：不在岸邊＝不能按', await ev(`return [pl._acts.unsail, await go(11, 10), pl._acts.unsail].join('|');`), 'dis|11,10|en');
    t.eq('下船：走上岸、船留在原地', await ev(`pl.cmd({ent: pl, act: 'unsail'}); await until(() => !pl.sailing && pl.sta === 'idle'); return [my(), boats(), pl._acts.unsail, !!pl.bb.tile.water, map.waterTaken(11, 10)].join('|');`), '11,9|11,10|hide|false|true');
    t.eq('人離開船的 container、回到原來的高度', await ev(`return [!!pl.parentContainer, pl.carrier, pl.view.y, boat().view.shape.list.includes(pl)].join();`), 'false,,0,false');
    t.eq('水邊兩格的點岸上＝自動划到岸邊走上去', await ev(`pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle'); await go(11, 13); const r = await go(8, 14); return [r, pl.sailing, boats()].join('|');`), '8,14|false|10,14');
    t.eq('橋當碼頭：從橋上上船、下到橋上', await ev(`pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle'); await go(13, 12); const r = [await go(14, 12), pl.sailing, boats()];
        pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle'); return [...r, my()].join('|');`), '14,12|false|13,12|13,12');

    // ---- 船頭方向 ----
    const UP = 'boat-up-back,boat-up-front', DOWN = 'boat-down-back,boat-down-front', LEFT = 'boat-back<,boat-front<', RIGHT = 'boat-back,boat-front';
    await ev(`await go(12, 12);`);
    t.eq('船頭：上、下、左、右照划的方向；斜的看左右', await ev(`const r = [];
        for (const [x, y] of [[12, 11], [12, 12], [11, 12], [12, 12], [11, 11], [12, 10]]) {await go(x, y); r.push(hull());} return r.join('|');`),
        [UP, DOWN, LEFT, RIGHT, LEFT, RIGHT].join('|'));
    await ev(`await go(11, 12); await go(11, 11);`);
    await shot('up');
    t.eq('只是轉身：船頭不變', await ev(`pl.face(at(16, 11)); const a = hull(); pl.face(at(8, 11)); return a === hull() && a;`), UP);
    t.eq('下船：船保持朝上停著（走上岸那一步不轉）', await ev(`await go(10, 12); await go(10, 11); await go(9, 11); return [pl.sailing, boats(), boat().getLook()].join('|');`), 'false|10,11|u');
    await shot('park');
    await t.gotoMap('m/m_04x06');
    t.eq('換地圖回來還是朝上、再上船從朝上開始', await ev(`const a = boat().getLook(); stand(9, 11); pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle'); return [a, hull()].join('|');`), 'u|' + UP);
    await ev(`await go(10, 12); await go(10, 13);`);
    await shot('down');
    await ev(`await go(13, 12);`);

    // ---- 船上做事 ----
    await t.give('fishing_rod', 1);
    t.eq('船上能釣魚', await ev(`const c = cell(12, 12); await c.aEmit('fish', pl); const s = pl.sta; pl.aimCancel(); return s;`), 'aim');
    t.eq('船上拋竿範圍、技能起點、身上的粒子都在人的世界位置', await ev(`const c = cell(12, 12); await c.aEmit('fish', pl); const [x, y] = my().split(',').map(Number);
        const r = [pl.aimHover(at(x - 1, y)), pl.aimHover(at(x - 8, y))]; pl.aimCancel(); r.push(pl.coms.ability.x === pl.pos.x && pl.coms.ability.y === pl.pos.y);
        const fx = pl.coms.disp._fxParticle({}, Object.keys(gs.cache.json.get('particle')).find(k => !gs.cache.json.get('particle')[k].local)); r.push(Math.abs(fx.emitter.follow.x - pl.pos.x) < 1); fx.stop(true); return r.join();`), 'true,false,true,true');
    t.eq('船上被打退：不動', await ev(`const act = pl.coms.action, fake = Object.create(act); Object.defineProperty(fake, 'root', {value: {pos: at(12, 12)}});
        await go(12, 11); await go(11, 12); await fake._knock(pl, 2); return [my(), map.waterTaken(11, 12), pl.sailing].join('|');`), '11,12|true|true');
    t.eq('船上存檔讀回來還在船上', await ev(`gs.save(); return JSON.stringify(d.Record.game.player.sail);`), '{"prefab":"boat-01","look":"l"}');
    await t.eval(d => {window.__oldPlayer = d.GM.player; const gs = d.game.scene.getScene('GameScene'); gs.scene.start('GameScene', {map: 'm/m_04x06', pos: d.Record.game.pos});});
    await t.waitReady('m/m_04x06');
    t.eq('讀回來：位置、佔格、船圖', await ev(`return [my(), pl.sailing, boats(), map.getWeight(pl.pos), map.waterTaken(11, 12), hull()].join('|');`), '11,12|true||0|true|boat-back<,boat-front<');
    await t.gotoMap('m/m_04x06');
    t.eq('不是划船離開（傳送）：船漂到岸邊留著，人在地上', await ev(`return [pl.sailing, boats()].join('|');`), 'false|10,12');

    // ---- 道具船 ----
    await t.give('boat', 1);
    await ev(`stand(12, 9); const c = {id: 'boat', count: 1}; gs.enterPlaceMode(d.DB.item('boat'), {content: c, empty() {pl.consumeItem?.({id: 'boat', count: 1});}});`);
    t.eq('放船：只能放在靠岸的空水格', await ev(`return [[12, 10], [12, 11], [11, 9], [13, 10]].map(([x, y]) => gs.isPlaceable(at(x, y))).join();`), 'true,false,false,true');
    t.eq('放下去', await ev(`gs.doPlace(at(12, 10)); const b = d.objs().find(g => g.usage === 'boat' && g.bb.id); return [map.worldToTile(b.x, b.y - 16).join(), acts(b)].join('|');`), '12,10|observe,pickup,sail');
    t.eq('包包的船用掉了', await has('boat'), 0);
    t.eq('自己的船划完下來還是自己的', await ev(`const b = d.objs().find(g => g.bb.id === 'boat'); pl.cmd({ent: b, act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle'); const s = JSON.stringify(pl.coms.sail.save());
        await go(11, 10); pl.cmd({ent: pl, act: 'unsail'}); await until(() => !pl.sailing && pl.sta === 'idle'); return [s, boats()].join('|');`), '{"sail":{"prefab":"boat-01","id":"boat","look":"r"}}|10,12 11,10');
    await t.gotoMap('m/m_04x06');
    t.eq('換地圖回來：公用船跟自己的船都在原地', await ev(`return d.objs().filter(g => g.usage === 'boat').map(g => map.worldToTile(g.x, g.y - 16).join() + (g.bb.id ?? '')).sort().join(' ');`), '10,12 11,10boat');
    t.eq('收回包包', await ev(`stand(11, 9); const b = d.objs().find(g => g.bb.id === 'boat'); await b.aEmit('pickup', pl); return [pl.queryItem(i => i.id === 'boat').length, boats(), map.waterTaken(11, 10)].join('|');`), '1|10,12|false');

    // ---- 打不到又挨打就退 ----
    await ev(`stand(10, 12); pl.cmd({ent: boat(), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle', 4000); await go(12, 13); new (map.constructor.classOf('npc'))(gs, at(8, 13).x, at(8, 13).y).init_runtime('bandit-1');`);
    t.eq('隔水挨打：打不到又挨打＝退到看不見；有射程的不退；走得到就照常追', await ev(`
        const rat = gs.roles.find(r => !r.isPlayer && r.isAlive && r.canReach); const p = at(8, 13);
        rat.removeWeight(); rat.x = p.x; rat.y = p.y; rat.addWeight();
        const bb = rat.bb; bb.meta = {...bb.meta, style: 'aggressive'}; rat.atkReach = () => 1; bb.retreat = false; bb.hurtByPlayer = false;
        const ai = rat.coms.ai, R = ai.behaviors.find(x => x.name === 'RETREAT'), s = () => R.score(ai.ctx);
        const out = [rat.canReach(pl), s()[0]];
        rat.emit('underatk', pl.id); out.push(s()[0]);
        rat.atkReach = () => 8; out.push(!!rat.shootPos(pl)); bb.retreat = false; rat.emit('underatk', pl.id); out.push(s()[0]); rat.atkReach = () => 1;
        rat.emit('underatk', pl.id); s(); const d0 = Math.abs(rat.x - pl.pos.x);
        for(let i = 0; i < 12 && s()[0]; i++) {await R.act(ai.ctx);}
        out.push(Math.abs(rat.x - pl.pos.x) + Math.abs(rat.y - pl.pos.y) > d0, s()[0], bb.retreat);
        rat.removeWeight(); rat.x = p.x; rat.y = p.y; rat.addWeight(); await go(10, 13);
        out.push(rat.canReach(pl)); rat.emit('underatk', pl.id); out.push(s()[0]); await wait(600); gs.roles.splice(gs.roles.indexOf(rat), 1); rat._remove();
        return out.join();`), 'false,0,3.5,true,0,true,0,false,true,0');

    // ---- 跨地圖水路 ----
    t.eq('水面出口：沒坐船看不到', await ev(`return [gs._waterExits.map(e => e.tx).join(), gs._waterExits.some(e => e.exit.visible)].join('|');`).then(s => s.split('|')[0]), '40,41,42,43');
    await ev(`map.addRuntime('boat', at(40, 4).x, at(40, 4).y + 16, {prefab: 'boat-01'}); await go(10, 13); pl.cmd({ent: pl, act: 'unsail'}); await until(() => !pl.sailing && pl.sta === 'idle');`);
    t.eq('下船後出口收起', await ev(`return gs._waterExits.some(e => e.exit.visible);`), false);
    await ev(`stand(39, 4); pl.cmd({ent: d.objs().find(g => g.usage === 'boat' && map.worldToTile(g.x, g.y - 16)[0] === 40), act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle');`);
    t.eq('上船後出口出現', await ev(`return gs._waterExits.every(e => e.exit.visible);`), true);
    t.eq('對面沒有水＝不讓過、跳提示', await ev(`const msgs = []; const M = d.Ui.get(d.UI.TAG.MESSAGE), o = M.push; M.push = function(m) {msgs.push(m); return o.call(this, m);};
        pl.cmd({ent: gs._waterExits.find(e => e.tx === 43).exit, act: 'enter'}); await until(() => msgs.length); M.push = o; return [msgs.join(), gs._transitioning, pl.sailing, my()].join('|');`), '前面沒有水路|false|true|43,0');
    await t.eval(d => {window.__oldPlayer = d.GM.player; const gs = d.game.scene.getScene('GameScene'); d.GM.player.cmd({ent: gs._waterExits.find(e => e.tx === 41).exit, act: 'enter'});});
    await t.waitReady('m/m_04x05');
    t.eq('接得上＝划過去，人還在船上', await ev(`await wait(300); return [my(), pl.sailing, gs._waterExits.map(e => e.tx).join()].join('|');`), `41,${H - 2}|true|40,41`);
    await shot('edge');

    // ---- 配方 ----
    await t.gotoMap('m/m_04x06');
    await t.give('plank', 10); await t.give('axe-1', 1);
    t.eq('工作台做木船：10 木板＋斧頭', await ev(`return [pl.recipesAt('bench').some(([id]) => id === 'boat'), JSON.stringify(d.DB.recipe('boat').in), d.DB.recipe('boat').time].join('|');`), 'true|{"plank":10}|180');
});
