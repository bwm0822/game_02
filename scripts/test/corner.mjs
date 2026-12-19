// 斜走（docs/anchor.md「斜走」）：側格有一個是阻擋就不能斜走；角色、橋、椅子不算；體型圖、船、逃跑、擊退、衝刺、視線不變；node scripts/test/corner.mjs
import {run} from './harness.mjs'
import {testMap, useMap} from './watermap.mjs'
import {findPath} from '../../src/data/navgrid.js'

const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player, W = d.GM.W, one = {w: 32, h: 32};
    const at = (x, y) => map.tileToWorld(x, y), my = (p = pl) => map.worldToTile(p.x, p.y).join();
    const put = (go, x, y) => {go.removeWeight(); const p = at(x, y); go.x = p.x; go.y = p.y; go.addWeight();};
    const path = (x, y, go = pl) => {go.removeWeight(); const p = go.getPath(go.pos, [at(x, y)]); go.addWeight(); return p?.state > -1 ? p.pts.map(q => my(q)).join(' ') : 'none';};
    const wall = (x, y, on) => map.setWeight(at(x, y), on ? 0 : 1);
    const thing = (x, y, on, w = W.BLOCK) => map.updateGrid(at(x, y), on ? w : -w, one);
    const spawn = (id, x, y) => {const n = new (map.constructor.classOf('npc'))(gs, at(x, y).x, at(x, y).y); n.init_runtime(id); return n;};
    const kill = n => {gs.roles.splice(gs.roles.indexOf(n), 1); n._remove();};
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (ok, ms = 15000) => {for(const t = Date.now(); Date.now() - t < ms; await wait(50)) {if(ok()) {return true;}} return false;};`;

run('斜走', async t => {
    // ---- 純函式（作息路網、工具的路線）----
    const g = (...rows) => rows.map(r => [...r].map(Number));
    t.eq('路網：空地斜走一步', JSON.stringify(findPath(g('11', '11'), [0, 0], [1, 1])), '[[1,1]]');
    t.eq('路網：A0／1B 走 A→1→B', JSON.stringify(findPath(g('10', '11'), [0, 0], [1, 1])), '[[0,1],[1,1]]');
    t.eq('路網：兩側都擋＝走不到', findPath(g('10', '01'), [0, 0], [1, 1]), null);

    // ---- 遊戲：湖（40,5 8×8），右邊一座 2 格寬的橋（44～45） ----
    const bridges = [];
    for (let y = 5; y < 13; y++) bridges.push([44, y, 4], [45, y, 4]);
    await useMap(t.page, testMap([[40, 5, 8, 8]], [], bridges));
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);
    await t.newGame();
    await t.gotoMap('m/m_04x06');

    t.eq('空地照樣斜走', await ev(`put(pl, 20, 20); return path(21, 21);`), '21,21');
    t.eq('一側是牆＝直走繞過去', await ev(`wall(21, 20, true); const r = path(21, 21); wall(21, 20, false); return r;`), '20,21 21,21');
    t.eq('一側是固定物件＝直走繞過去', await ev(`thing(20, 21, true); const r = path(21, 21); thing(20, 21, false); return r;`), '21,20 21,21');
    t.eq('兩側都擋＝鑽不過對角縫', await ev(`wall(21, 20, true); wall(20, 21, true); const p = path(21, 21).split(' '); wall(21, 20, false); wall(20, 21, false); return p.length > 2;`), true);
    t.eq('椅子（weight 10）、開著的門（19）不算', await ev(`thing(21, 20, true, 10); thing(20, 21, true, W.DOOR - 1); const r = path(21, 21); thing(21, 20, false, 10); thing(20, 21, false, W.DOOR - 1); return r;`), '21,21');
    t.eq('角色不算，走開後也沒留下', await ev(`const a = spawn('bandit-1', 21, 20), b = spawn('bandit-1', 20, 21); const r = [path(21, 21)]; kill(a); kill(b);
        r.push(map.getWeight(at(21, 20)), map._staticWeight(21, 20), map.graph.grid[20][21].role); return r.join('|');`), '21,21|1|1|0');
    t.eq('牆上剛好有角色：牆還是算', await ev(`thing(21, 20, true); const a = spawn('bandit-1', 21, 20); const r = path(21, 21); kill(a); thing(21, 20, false); return r;`), '20,21 21,21');
    t.eq('真的走過去也照路線', await ev(`wall(21, 20, true); const seen = []; pl.cmd({pt: at(21, 21)}); await until(() => {const k = my(); if(seen.at(-1) !== k) {seen.push(k);} return k === '21,21' && pl.sta === 'idle';}); wall(21, 20, false); return seen.at(-1) + '|' + seen.includes('20,21');`), '21,21|true');

    // ---- 佔兩格 ----
    t.eq('狼：身體旁邊有牆才擋', await ev(`const w = spawn('wolf', 25, 20); const r = [path(26, 21, w)]; wall(27, 20, true); r.push(path(26, 21, w)); wall(27, 20, false); wall(25, 21, true); r.push(path(26, 21, w)); wall(25, 21, false); kill(w); return r.join('|');`),
        '26,21|25,21 26,21|26,20 26,21');

    // ---- 水、橋、船 ----
    t.eq('岸角：水算阻擋', await ev(`put(pl, 43, 4); return path(44, 5);`), '44,4 44,5');
    t.eq('寬橋上可以斜走', await ev(`put(pl, 44, 7); return path(45, 8);`), '45,8');
    t.eq('側格是水的橋角：直走', await ev(`put(pl, 44, 12); return path(43, 13);`), '44,13 43,13');
    t.eq('船：水面斜走、停著的船／橋角擋', await ev(`const boat = (x, y) => map.addRuntime('boat', at(x, y).x, at(x, y).y + 16, {prefab: 'boat-01'});
        const b = boat(40, 7); put(pl, 39, 7); pl.cmd({ent: b, act: 'sail'}); await until(() => pl.sailing && pl.sta === 'idle');
        const r = [path(41, 8)]; const c = boat(41, 7); r.push(path(41, 8)); c._remove(); r.push(path(41, 8));
        pl.cmd({ent: pl, act: 'unsail'}); await until(() => !pl.sailing && pl.sta === 'idle'); return r.join('|');`), '41,8|40,8 41,8|41,8');

    // ---- 逃跑、擊退、衝刺、視線 ----
    t.eq('逃跑：斜角有牆就換方向', await ev(`const s = at(19, 19), p = at(20, 20), r = [my(map.flee(p, s))]; wall(21, 20, true); r.push(my(map.flee(p, s))); wall(21, 20, false); return r.join('|');`), '21,21|20,21');
    t.eq('擊退：停在牆角前', await ev(`put(pl, 30, 20); const act = Object.create(pl.coms.action); Object.defineProperty(act, 'root', {value: {pos: at(29, 19)}});
        const r = []; await act._knock(pl, 2); r.push(my()); put(pl, 30, 20); wall(32, 21, true); await act._knock(pl, 2); r.push(my()); put(pl, 30, 20); wall(32, 21, false); wall(31, 20, true); await act._knock(pl, 2); r.push(my()); wall(31, 20, false); return r.join('|');`),
        '32,22|31,21|30,20');
    t.eq('衝刺的線：一側擋就不行；視線、走路判斷照舊', await ev(`const a = at(20, 20), b = at(23, 23), f = () => [map.los(a, b, {walk: true, corner: true}), map.los(a, b, {walk: true}), map.los(a, b)].join();
        const r = [f()]; map.setWeight(at(22, 21), 0); map.blockGrid[21][22] = 1; r.push(f()); map.blockGrid[22][21] = 1; r.push(f()); map.blockGrid[21][22] = map.blockGrid[22][21] = 0; map.setWeight(at(22, 21), 1); return r.join('|');`),
        'true,true,true|false,true,true|false,false,false');
    t.eq('衝刺落點：換成不削牆角的那格', await ev(`put(pl, 20, 20); const ab = pl.coms.ability, rect = {x0: 23, y0: 23, x1: 23, y1: 23}, f = () => {const p = ab._dashLandingAt(rect, 5); return p && my(p);};
        const r = [f()]; wall(21, 20, true); const q = f(); r.push(q !== '22,22'); wall(21, 20, false); return r.join('|');`), '22,22|true');
    t.eq('斜角貼身、隔著牆角：照樣打得到（原地）', await ev(`put(pl, 20, 20); wall(21, 20, true); const p = pl.coms.ability._dashLandingAt({x0: 21, y0: 21, x1: 21, y1: 21}, 5); wall(21, 20, false); return p && my(p);`), '20,20');
});
