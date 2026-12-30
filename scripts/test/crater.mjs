// 隕石坑（技能 mark）：空地才留、大小、餘燼、變淡、5 回合後清掉、不擋路、換地圖不殘留；node scripts/test/crater.mjs
import {run} from './harness.mjs'

run('crater', async t => {
    await t.newGame();
    const r = await t.eval(async d => {
        const {GM} = d, out = {}, p = d.GM.player, scene = p.scene, map = scene.map;
        const {GroundMark} = await import('/src/misc/effs.js');
        const {default: TimeSystem} = await import('/src/systems/time.js');
        const {default: Dummy} = await import('/src/roles/dummy.js');
        const marks = () => scene.children.list.filter(o => o instanceof GroundMark);
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const until = async f => {for (let i = 0; i < 100 && !f(); i++) await sleep(100); return !!f();};
        const mark = d.DB.ability('meteorshower').mark;
        out.tex = scene.textures.exists(mark.img) && scene.textures.exists(mark.glow);

        // 7×7 空地
        const free = (x, y) => map.getWeightByTile(x, y) === GM.W.EMPTY && !map.isBlocked(x, y);
        let o;
        for (let y = 1; y < map.map.height - 7 && !o; y++)
            for (let x = 1; x < map.map.width - 7 && !o; x++)
                if (Array.from({length: 49}, (_, i) => free(x + i % 7, y + Math.floor(i / 7))).every(Boolean)) o = [x, y];
        const at = (x, y) => map.tileToWorld(o[0] + x, o[1] + y);
        p.updatePos(at(0, 0));
        const foe = new Dummy(scene, at(3, 3).x, at(3, 3).y).init_runtime({id: 'dummy'});
        const weights = () => Array.from({length: 49}, (_, i) => map.getWeightByTile(o[0] + i % 7, o[1] + Math.floor(i / 7))).join();
        const before = weights(), n0 = TimeSystem.list.length;

        p.learnAbility('meteorshower');
        out.cast = await p.useAb(foe, 'meteorshower', at(3, 3));
        const ms = marks(), key = m => map.worldToTile(m.x, m.y).join();
        out.count = ms.length;
        out.uniq = new Set(ms.map(key)).size;
        out.under = ms.some(m => key(m) === map.worldToTile(foe.x, foe.y).join());
        const size = ms.map(m => m.list[0].displayWidth);
        out.size = size.every(w => w >= 29.9 && w <= 52.6) && new Set(size).size > 1;
        out.depth = ms.every(m => m.depth < p.depth && m.depth > 0);
        out.walk = weights() === before;

        const has = () => ms.map(m => +!!m.glow).join('');
        const line = [];
        const turn = async () => {await TimeSystem.aEmit(1); await sleep(50); line.push(`${ms[0].age}${ms[0].glow ? 'g' : ''}`);};
        await turn(); await turn();
        out.glowGone = await until(() => ms.every(m => m.list.length === 1));
        await turn(); await turn();
        out.solid = ms.every(m => m.alpha === 1);
        await turn();
        out.faded = await until(() => ms.every(m => Math.abs(m.alpha - 0.4) < 0.01));
        out.stay = marks().length === out.count;
        await TimeSystem.aEmit(1);
        out.line = line.join();
        out.gone = await until(() => !marks().length);
        out.unreg = TimeSystem.list.length === n0;

        // 不能留坑的格子：地圖上實際的牆／物件跟水
        const act = p.coms.action, tile = f => {
            for (let y = 0; y < map.map.height; y++) for (let x = 0; x < map.map.width; x++) if (f(x, y)) return map.tileToWorld(x, y);
        };
        const leave = pos => {const n = marks().length; act._leaveMark(mark, pos, 60); return marks().length - n;};
        const wall = tile((x, y) => map.isBlocked(x, y)), obj = tile((x, y) => !map.isBlocked(x, y) && map._staticWeight(x, y) >= GM.W.BLOCK);
        out.wall = wall && leave(wall);
        out.obj = obj && leave(obj);
        const w = at(5, 5), [wx, wy] = map.worldToTile(w.x, w.y);
        const was = map.wasWater;
        map.wasWater = (x, y) => (x === wx && y === wy) || was.call(map, x, y);
        out.water = leave(w);
        map.wasWater = was;
        out.ground = leave(w);
        // 睡覺一次跳很多分鐘
        await TimeSystem.aEmit(10);
        out.skip = await until(() => !marks().length);
        leave(w);
        window.__marks = marks();
        return out;
    });
    t.check('坑和餘燼的圖有載入', r.tex);
    t.check('放得出流星雨', r.cast);
    t.eq('空地上 10 顆＝10 個坑', r.count, 10);
    t.eq('一格一個', r.uniq, 10);
    t.check('砸中敵人的那顆也留坑', r.under);
    t.check('坑的大小跟著隕石走（30～52px）', r.size);
    t.check('畫在地面上、角色下面', r.depth);
    t.check('不佔格', r.walk);
    t.eq('回合：施放那回合不算、第 1 回合有餘燼', r.line, '0g,1,2,3,4');
    t.check('餘燼淡掉', r.glowGone);
    t.check('第 4 回合還沒變淡', r.solid);
    t.check('第 5 回合變淡', r.faded);
    t.check('第 5 回合還在', r.stay);
    t.check('5 回合後清掉', r.gone);
    t.check('清掉後不再聽時間', r.unreg);
    t.eq('牆：不留坑', r.wall, 0);
    t.eq('擋路的物件：不留坑', r.obj, 0);
    t.eq('水：不留坑', r.water, 0);
    t.eq('空地：留坑', r.ground, 1);
    t.check('一次跳 10 分鐘也清掉', r.skip);

    await t.gotoMap('m_00_00/house-01');
    t.check('換地圖：坑跟著銷毀', await t.eval(async () => {
        const {default: TimeSystem} = await import('/src/systems/time.js');
        await TimeSystem.aEmit(1);
        return window.__marks.length === 1 && window.__marks.every(m => !m.scene);
    }));
});
