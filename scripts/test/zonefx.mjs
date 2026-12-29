// 區域特效的整片設定 fx.zone（src/core/zonefx.js）：毒霧分排深度、牆壁格不冒、由內往外、最後一回合變淡、結束清乾淨；火牆照舊
import {run} from './harness.mjs'

run('zonefx', async t => {
    await t.newGame();
    const r = await t.eval(async d => {
        const {default: HazardZone} = await import('/src/items/hazardzone.js');
        const p = d.GM.player, scene = p.scene, map = scene.map, {GM} = d, out = {};
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const until = async f => {for (let i = 0; i < 400 && !f(); i++) await sleep(20); return !!f();};
        const free = (x, y) => map.getWeightByTile(x, y) === GM.W.EMPTY && !map.isBlocked(x, y);
        let o;
        for (let y = 1; y < map.map.height - 6 && !o; y++)
            for (let x = 1; x < map.map.width - 6 && !o; x++)
                if (Array.from({length: 25}, (_, i) => free(x + i % 5, y + Math.floor(i / 5))).every(Boolean)) o = [x, y];
        const c = map.tileToWorld(o[0] + 2, o[1] + 2);
        const lights0 = scene.lights.lights.length;
        const make = id => new HazardZone(scene, c.x, c.y).init_runtime({...d.DB.ability(id)}, p);

        // 右上角兩格當成牆
        const can = map.canPlaceZoneCell;
        const walls = [[1, -2], [2, -2]].map(([x, y]) => [c.x + x * GM.TILE_W, c.y + y * GM.TILE_H]);
        map.canPlaceZoneCell = function (pt, ...a) {return walls.some(([x, y]) => x === pt.x && y === pt.y) ? false : can.call(this, pt, ...a);};
        const z = make('poisonmist');
        map.canPlaceZoneCell = can;
        const fx = Object.values(z.coms).map(x => x._fx).find(Boolean);
        const cfg = d.DB.fx('poisonmist').zone;
        out.cells = [fx.cells.length, z.hasCell(1, -2)];
        const at = (x, y) => fx.cells.find(k => k.gx === x && k.gy === y).fx.holder;
        const spawning = z.playSpawn();
        await until(() => at(0, 0).visible);
        out.order = [at(0, 0).visible, at(2, 2).visible];
        await spawning;
        const ems = fx.parts.map(k => k.emitter);
        out.rows = [ems.length, ems.map(e => e.depth - c.y).sort((a, b) => a - b).join()];
        out.ground = fx.cells.every(k => k.fx.holder.depth < 1);
        out.lit = [ems.every(e => e.pipeline.name === 'Light2D'), fx.cells.every(k => k.fx.pic._img.pipeline.name === 'Light2D')];
        // 出生點：最上排直接問 emitter 的發射範圍
        const top = ems.find(e => e.depth === c.y - 2 * GM.TILE_H + 1), pt = {x: 0, y: 0};
        let bad = 0;
        for (let i = 0; i < 300; i++) {top.emitZones[0].source.getRandomPoint(pt); if (pt.x > GM.TILE_W / 2) bad++;}
        out.wall = bad;
        await until(() => Math.abs(fx.light.intensity - cfg.light.i) < 0.001);
        out.light = [scene.lights.lights.length - lights0, Math.abs(fx.light.intensity - cfg.light.i) < 0.001];

        z._updateTime();
        await sleep(100);
        out.full = ems[0].alpha;
        z._updateTime();
        out.fade = await until(() => Math.abs(ems[0].alpha - cfg.fade) < 0.001 && Math.abs(fx.light.intensity - cfg.light.i * cfg.fade) < 0.001);
        z._updateTime();
        out.stopped = ems.every(e => !e.emitting);
        out.gone = await until(() => !z.scene);
        out.clean = [ems.filter(e => e.active).length, scene.lights.lights.length - lights0];

        // 還在漫開時就被移除：不留 emitter、燈
        const z2 = make('poisonmist'), fx2 = Object.values(z2.coms).map(x => x._fx).find(Boolean);
        z2.playSpawn();
        await until(() => fx2.parts.length > 0);
        z2._remove();
        await sleep(900);
        out.early = [fx2.parts.filter(k => k.emitter).length, scene.lights.lights.length - lights0];

        // 火牆沒有 zone：整片一個 emitter、最上層、不吃光照、沒有燈
        const w = make('firewall'), fw = Object.values(w.coms).map(x => x._fx).find(Boolean);
        const hold = (x) => fw.cells.find(k => k.gx === x)?.fx.holder;
        const ws = w.playSpawn();
        await until(() => hold(0).visible);
        out.fireOrder = [hold(0).visible, hold(2).visible];
        await ws;
        out.fireShown = fw.cells.every(k => k.fx.holder.visible);
        const we = fw.parts[0].emitter;
        out.fire = [fw.parts.length, we.depth === Infinity, we.pipeline.name === 'Light2D', fw.light, fw.cells[0].fx.holder.depth - fw.cells[0].y];
        w._remove();

        // 火牆、暴風雪：中心右邊那格是牆，粒子不從那格冒、其他每格都有
        out.wallPart = {};
        for (const id of ['firewall', 'blizzard'])
        {
            const wx = c.x + GM.TILE_W;
            map.canPlaceZoneCell = function (pt, ...a) {return pt.x === wx && pt.y === c.y ? false : can.call(this, pt, ...a);};
            const g = make(id), gx = Object.values(g.coms).map(x => x._fx).find(Boolean);
            map.canPlaceZoneCell = can;
            await g.playSpawn();
            const em = gx.parts[0].emitter, seen = new Set();
            for (let i = 0; i < 1500; i++)
            {
                const q = em.emitZones[0].source.getRandomPoint({});
                seen.add([Math.round((q.x + em.x - c.x) / GM.TILE_W), Math.round((q.y + em.y - c.y) / GM.TILE_H)].map(v => v + 0).join());
            }
            out.wallPart[id] = [seen.has('1,0'), seen.size === gx.cells.length, em.depth === Infinity];
            g._remove();
        }
        return out;
    });
    t.eq('牆壁格不生成', JSON.stringify(r.cells), '[23,false]');
    t.eq('由內往外：中心出現時角落還沒', JSON.stringify(r.order), '[true,false]');
    t.eq('一排一個 emitter、深度＝那排中心 +1', JSON.stringify(r.rows), JSON.stringify([5, '-63,-31,1,33,65']));
    t.check('底色貼地', r.ground);
    t.eq('霧跟底色吃光照', JSON.stringify(r.lit), '[true,true]');
    t.eq('牆壁格不冒霧（300 次落在牆裡的次數）', r.wall, 0);
    t.eq('多一盞微光', JSON.stringify(r.light), '[1,true]');
    t.eq('第 1 回合後還是全濃', r.full, 1);
    t.check('剩最後 1 回合：霧跟光淡到 zone.fade', r.fade);
    t.check('到期停止冒霧', r.stopped);
    t.check('殘霧散完才銷毀', r.gone);
    t.eq('結束後粒子、燈都清掉', JSON.stringify(r.clean), '[0,0]');
    t.eq('漫開途中移除也清乾淨', JSON.stringify(r.early), '[0,0]');
    t.eq('火牆：中心出現時最外側還沒亮', JSON.stringify(r.fireOrder), '[true,false]');
    t.check('火牆：長完全部看得到', r.fireShown);
    for (const [id, v] of Object.entries(r.wallPart)) t.eq(`${id}：牆壁格不冒粒子、其他格都有、照舊在最上層`, JSON.stringify(v), '[false,true,true]');
    t.eq('火牆照舊', JSON.stringify(r.fire), JSON.stringify([1, true, false, null, 1]));
});
