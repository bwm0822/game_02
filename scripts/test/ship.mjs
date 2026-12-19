// 大船（docs/boat.md「大船」）：3×3 佔格、上下甲板、掌舵／離開舵、轉向、整艘船的尋路、甲板前後遮擋、甲板上釣魚／存讀／衝刺／掉東西、怪上不去、跨地圖、地圖檢查；node scripts/test/ship.mjs
// 地圖用攔截的：m_04x06 畫一個湖（10,10 16×10）＋一條流到上邊界的河（36,0 8×8，跟湖不通）；上面的 m_04x05 底邊接上 36～43
import fs from 'fs'
import {run} from './harness.mjs'
import {waterIssues, hullOf, waterSpot} from '../../src/data/waterdata.js'

const A = new URL('../../public/assets/', import.meta.url);
const json = f => JSON.parse(fs.readFileSync(new URL(f, A), 'utf8'));
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
const pf = json('json/prefab.json')['ship-01'];

function paint(name, rects, objs = [])
{
    const d = json(`maps/m/${name}.json`);
    const gid = d.tilesets.find(t => t.source.endsWith('terrain_tiles_v2.tsj')).firstgid + 153;
    const buf = Buffer.alloc(d.width * d.height * 4);
    for (const [x0, y0, w, h] of rects) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) buf.writeUInt32LE(gid, (y * d.width + x) * 4);
    d.layers.find(l => l.name === 'water').data = buf.toString('base64');
    if (objs.length) d.layers.find(l => l.name === 'obj').objects = objs;
    return d;
}
const waterObj = (id, tx, ty, water) => ({id, name: '', type: 'water', point: true, x: tx*32 + 16, y: ty*32 + 16, width: 0, height: 0, rotation: 0, visible: true, properties: [{name: 'water', type: 'string', value: water}]});
// 中央格 (tx,ty)：錨點＝佔格底邊中間，Tiled 的位置＝縮圖左下角
const shipObj = (id, tx, ty) => ({id, template: '../../templates/prefabs/ship-01.tj', x: tx*32 + 16 + pf.thumb.x, y: ty*32 + 64 + pf.thumb.y + pf.thumb.h});

const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player, EN = d.GM.EN;
    const at = (x, y) => map.tileToWorld(x, y), tile = p => map.worldToTile(p.x, p.y).join(), my = () => tile(pl.pos);
    const ships = () => d.objs().filter(g => g.usage === 'boat'), ship = () => ships()[0], mid = (s = ship()) => tile(s.posG);
    const cell = (x, y) => d.objs().find(g => g.usage === 'pool' && map.worldToTile(g.x, g.y + 16).join() === x + ',' + y);
    const stand = (x, y) => {pl.removeWeight(); const p = at(x, y); pl.x = p.x; pl.y = p.y; pl.addWeight(); pl.updateDepth();};
    const acts = (c) => Object.keys(c._acts).filter(k => c._acts[k] === EN).sort().join();
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (ok, ms = 15000) => {for(const t = Date.now(); Date.now() - t < ms; await wait(50)) {if(ok()) {return true;}} return false;};
    const go = async (x, y) => {pl.cmd({pt: at(x, y)}); await until(() => pl.sta === 'idle' && my() === x + ',' + y, 12000); await wait(60); return my();};
    const path = (x, y) => {pl.findPath({ep: at(x, y)}); const p = pl.bb.path; pl.bb.path = null; return p?.state > -1 ? p.pts.map(tile).join(' ') : 'none';};
    const order = () => ship().view.shape.list.filter(o => o.visible).map(o => o === pl ? 'player' : o.list?.[0]?.texture?.key).join();`;

run('大船', async t => {
    // ---- 純函式 ----
    t.eq('船的體型：中央格＝舵；小船 1×1', [hullOf(pf), hullOf(json('json/prefab.json')['boat-01'])].map(h => [h.tw, h.th, h.ax, h.ay, h.water].join()).join('|'), '3,3,1,1,true|1,1,0,0,true');
    const pond = (x, y) => x >= 0 && x < 5 && y >= 0 && y < 5;
    t.eq('停得下整艘船的地方：往外找', [waterSpot([2, 2], hullOf(pf), 2, pond), waterSpot([0, 2], hullOf(pf), 2, pond), waterSpot([-3, 2], hullOf(pf), 2, pond)].map(v => v?.join() ?? 'null').join('|'), '2,2|1,1|null');
    t.eq('甲板：四個方向一樣多格、第 0 格＝舵、都在佔格裡', Object.entries(pf.deck).map(([k, c]) => [k, c.length, c[0].join(), c.every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1), new Set(c.map(String)).size].join()).join('|'), 'r,6,0,0,true,6|l,6,0,0,true,6|u,6,0,0,true,6|d,6,0,0,true,6');
    const ts = [{tiles: [{id: 0, properties: [{name: 'water', value: true}]}]}];
    const data = new Array(49).fill(0); for (let y = 1; y < 5; y++) for (let x = 1; x < 5; x++) data[y*7 + x] = 1;
    const at = (x) => ({map: {width: 7, height: 7, tilewidth: 32, tileheight: 32, tilesets: [{firstgid: 1}], layers: [{type: 'tilelayer', data}]}, tilesets: ts,
        objs: [{id: 7, type: 'boat', caps: ['boat'], pf, gid: 1, x: x*32 + 16 + pf.thumb.x, y: 3*32 + pf.thumb.y + pf.thumb.h + 32, width: pf.thumb.w, height: pf.thumb.h, props: {prefab: 'ship-01'}}]});
    t.eq('地圖檢查：整艘都要在水上', [2, 4].map(x => waterIssues(at(x), {}).filter(i => i.id).map(i => i.msg).join()).join('|'), '|船不在水上（格 5,1 等 3 格）');

    // ---- 遊戲 ----
    const here = paint('m_04x06', [[10, 10, 16, 10], [36, 0, 8, 8]], [waterObj(101, 12, 12, 'lake'), waterObj(103, 41, 3, 'river'), shipObj(102, 11, 14)]);
    const H = json('maps/m/m_04x05.json').height;
    const up = paint('m_04x05', [[36, H - 8, 8, 8]], json('maps/m/m_04x05.json').layers.find(l => l.name === 'obj').objects.filter(o => !o.template?.endsWith('ship-01.tj')));
    await t.page.setRequestInterception(true);
    t.page.on('request', r => {
        const m = /maps\/m\/(m_04x0[56])\.json/.exec(r.url());
        return m ? r.respond({status: 200, contentType: 'application/json', body: JSON.stringify(m[1] === 'm_04x06' ? here : up)}) : r.continue();
    });
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);
    const shot = async name => {if (process.env.SHOT) {await ev(`gs.cameras.main.stopFollow(); gs.cameras.main.centerOn(pl.pos.x, pl.pos.y); gs.cameras.main.setZoom(3); await wait(400);`); await t.page.screenshot({path: process.env.SHOT.replace('.png', `-${name}.png`)}); await ev(`gs.cameras.main.setZoom(1); gs.setCameraFollow(0);`);}};
    const reload = async () => {await t.eval(d => {window.__oldPlayer = d.GM.player; const gs = d.game.scene.getScene('GameScene'); gs.save(); gs.scene.start('GameScene', {map: 'm/m_04x06', pos: d.Record.game.pos});}); await t.waitReady('m/m_04x06');};
    await t.newGame();
    await t.gotoMap('m/m_04x06');

    t.eq('Tiled 擺的大船：對齊格子、佔 3×3 水面、不能收', await ev(`return [mid(), acts(ship()), [[10, 13], [12, 15], [13, 14], [11, 12]].map(([x, y]) => map.waterTaken(x, y)).join()].join('|');`), '11,14|observe,sail|true,true,false,false');
    await ev(`stand(8, 14);`);
    await shot('moor');
    t.eq('從岸上走得上甲板，其他水面過不去', await ev(`return [path(11, 14).split(' ').at(-1), path(11, 11), path(10, 14)].join('|');`), '11,14|none|none');
    t.eq('怪眼裡甲板還是水：走不上來、也不會踩進去', await ev(`const n = gs.roles.find(r => !r.isPlayer); return [map.getWeight(at(10, 13)), map.isStandable(at(10, 13)), map.isStandable(at(10, 13), pl.bb.tile)].join();`), '0,false,true');
    t.eq('左鍵船＝走上甲板，還沒掌舵', await ev(`pl.cmd({ent: ship(), act: 'sail'}); await until(() => pl.carrier); await until(() => pl.sta === 'idle'); await wait(150); return [my(), pl.sailing, pl.carrier === ship(), ship().view.shape.list.includes(pl), ship().uid !== -1, acts(pl).split(',').includes('helm')].join('|');`), '10,13|false|true|true|true|true');
    t.eq('甲板上走動：只能站甲板格，船不動', await ev(`const r = [await go(11, 13), mid(), path(12, 13), path(10, 14), path(12, 14)]; return r.join('|');`), '11,13|11,14|none|none|11,14 12,14');
    t.eq('左鍵點甲板＝走過去，不是釣魚；旁邊的水面照舊', await ev(`return [cell(10, 13).walkOver, cell(10, 13).act ?? '-', cell(13, 14).walkOver].join('|');`), 'true|-|false');
    t.eq('走下船：任何靠岸的甲板格都行', await ev(`const r = [await go(9, 15), pl.carrier, pl.parentContainer, pl.view.y, map.getWeight(pl.pos) > 1]; return r.map(String).join('|');`), '9,15|null|null|0|true');
    t.eq('走到舵＝掌舵', await ev(`await go(11, 14); return [pl.sailing, ship().rider === pl, [pl.bb.tile.tw, pl.bb.tile.water].join(), acts(pl).split(',').includes('unhelm'), ship().uid].join('|');`), 'true|true|3,true|true|-1');
    t.eq('開船：整艘都要在水上，到得了的最邊邊', await ev(`const r = [await go(17, 14), mid(), ship().getLook(), map.waterTaken(11, 14), map.waterTaken(18, 15)]; r.push(path(25, 14).split(' ').at(-1)); return r.join('|');`), '17,14|17,14|r|false|true|24,14');
    await shot('r');
    t.eq('船頭朝四個方向、舵一直在正中央', await ev(`const r = []; for (const [x, y] of [[17, 12], [17, 14], [15, 14], [17, 14]]) {await go(x, y); r.push(ship().getLook() + mid());} return r.join(' ');`), 'u17,12 d17,14 l15,14 r17,14');
    t.eq('前後：船舷蓋住腳；船舵在人前面（朝下）、人後面（朝上）', await ev(`await go(17, 12); const u = order(); await go(17, 14); return u + '|' + order();`),
        'ship-up-back,ship-wheel,player,ship-cargo,ship-up-front|ship-down-back,ship-cargo,player,ship-wheel,ship-down-front');
    await shot('d');
    await ev(`await go(17, 12);`); await shot('u'); await ev(`pl.cmd({ent: pl, act: 'unhelm'}); await go(16, 13); await go(17, 12); await go(17, 14); pl.cmd({ent: pl, act: 'unhelm'}); await go(16, 13);`); await shot('deck'); await ev(`await go(17, 14);`);
    t.eq('點甲板＝離開舵走過去，船停著', await ev(`const p = (pl.findPath({ep: at(16, 14)}), pl.bb.path.walk); pl.bb.path = null; return [p, await go(16, 14), pl.sailing, mid(), ship().rider].map(String).join('|');`), 'true|16,14|false|17,14|null');
    t.eq('右鍵：掌舵走回去、離開舵站原地', await ev(`pl.cmd({ent: pl, act: 'helm'}); await until(() => pl.sailing); const a = my(); await wait(100); pl.cmd({ent: pl, act: 'unhelm'}); await wait(50); const r = [a, pl.sailing, my()]; pl.cmd({ent: pl, act: 'helm'}); await wait(50); return [...r, pl.sailing].join('|');`), '17,14|false|17,14|true');
    t.eq('轉向：甲板上的人跟著格子編號走', await ev(`await go(15, 14); await go(17, 14); pl.cmd({ent: pl, act: 'unhelm'}); await wait(50); await go(16, 13); const r = [ship().getLook(), my()]; for (const k of ['d', 'l', 'u', 'r']) {ship().turn(k); r.push(my());} return r.join(' ');`), 'r 16,13 18,13 18,15 16,15 16,13');

    // ---- 船上做事 ----
    await t.give('fishing_rod', 1);
    t.eq('甲板上釣魚：從人站的位置算，不能拋在船底', await ev(`await go(16, 13); pl.cmd({ent: cell(15, 13), act: 'fish'}); await until(() => pl.sta === 'aim', 4000); const r = [pl.sta, my(), pl.aimHover(at(14, 13)), pl.aimHover(at(17, 14)), pl.aimHover(at(22, 13))]; pl.aimCancel(); return r.join();`), 'aim,16,13,true,false,false');
    t.eq('掌舵時也能釣', await ev(`pl.cmd({ent: pl, act: 'helm'}); await until(() => pl.sailing && pl.sta === 'idle'); await wait(100); await cell(15, 13).aEmit('fish', pl); const s = pl.sta; pl.aimCancel(); return s;`), 'aim');
    t.eq('東西掉在船邊的水面，不會壓在船底', await ev(`pl.ctx.dropItem({id: 'plank', count: 1}); await wait(500); const p = d.objs().find(g => g.isDrop); const [x, y] = tile(p).split(',').map(Number); const r = [map.isWater(x, y), map.waterTaken(x, y)]; p._remove(); return r.join();`), 'true,false');
    t.eq('打退：船跟人都不動', await ev(`const act = pl.coms.action, fake = Object.create(act); Object.defineProperty(fake, 'root', {value: {pos: at(19, 14)}}); await fake._knock(pl, 2); return my() + '|' + mid();`), '17,14|17,14');
    t.eq('衝刺：只能落在自己的甲板', await ev(`const ab = pl.coms.ability, f = (x, y) => {const p = ab._dashLandingAt({x0: x, y0: y, x1: x, y1: y}, 5); return p ? tile(p) : '-';};
        const a = f(17, 17); await go(11, 14); const b = f(8, 14); pl.cmd({ent: pl, act: 'unhelm'}); await wait(50); return [a, b, f(9, 14), ship().getLook()].join('|');`), '-|-|10,14|l');
    t.eq('船頭直直開到岸邊：從船頭走得下去', await ev(`const r = [await go(8, 14), pl.carrier, mid()]; pl.cmd({ent: ship(), act: 'sail'}); await until(() => pl.carrier && pl.sta === 'idle'); return r.map(String).join('|') + '|' + my();`), '8,14|null|11,14|10,14');

    // ---- 存讀 ----
    await ev(`await go(12, 13);`);
    await reload();
    t.eq('甲板上存檔讀回來：站同一格', await ev(`return [my(), pl.carrier === ship(), pl.sailing, ships().length, mid(), pl.view.y].join('|');`), '12,13|true|false|1|11,14|-10');
    await ev(`await go(11, 14); await go(15, 15);`);
    await reload();
    t.eq('掌舵時存檔讀回來：還在掌舵', await ev(`return [my(), pl.sailing, ships().length, mid(), ship().getLook(), map.waterTaken(14, 14)].join('|');`), '15,15|true|1|15,15|r|true');
    await ev(`await go(18, 15);`);
    await t.gotoMap('m/m_04x06');
    t.eq('傳送離開：船漂到岸邊，上得去', await ev(`const [x, y] = mid().split(',').map(Number); return [!!pl.carrier, ship().deckCells().some(c => map.hasSide(...c, {around: true})), ships().length].join();`), 'false,true,1');

    // ---- 跨地圖 ----
    await ev(`map.addRuntime('boat', at(40, 6).x, at(40, 6).y + 48, {prefab: 'ship-01'}); stand(40, 8); await go(40, 6);`);
    t.eq('另一艘：掌舵後水面出口出現', await ev(`return [pl.sailing, gs._waterExits.some(e => e.exit.visible)].join();`), 'true,true');
    await t.eval(d => {window.__oldPlayer = d.GM.player; const gs = d.game.scene.getScene('GameScene'); d.GM.player.cmd({ent: gs._waterExits.find(e => e.tx === 40).exit, act: 'enter'});});
    await t.waitReady('m/m_04x05');
    t.eq('開過去：整艘在水上、還在掌舵', await ev(`await wait(300); const [x, y] = mid().split(',').map(Number); let ok = true; for (let dx = -1; dx < 2; dx++) {for (let dy = -1; dy < 2; dy++) {ok &&= map.isWater(x + dx, y + dy);}} return [pl.sailing, my() === mid(), ok, Math.abs(x - 40) < 3].join();`), 'true,true,true,true');
    await t.gotoMap('m/m_04x06');
    t.eq('原本那艘還在湖裡', await ev(`return ships().length;`), 1);
});
