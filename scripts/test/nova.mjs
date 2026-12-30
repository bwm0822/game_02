// 燃燒術的外觀（技能 nova、core/nova.js）：聚氣、火浪由內往外、掃到誰誰扣血、火柱、焦痕、牆後不燒、清乾淨；選技能時自己那格不畫格線；node scripts/test/nova.mjs
// SHOT=<資料夾>＝另外拍白天、晚上的慢動作圖(看外觀用)
import {run} from './harness.mjs'

run('nova', async t => {
    await t.newGame();
    const r = await t.eval(async d => {
        const {GroundMark} = await import('/src/misc/effs.js');
        const {default: AudioManager} = await import('/src/manager/audio.js');
        const {default: Dummy} = await import('/src/roles/dummy.js');
        const {default: Utility} = await import('/src/core/utility.js');
        const {GM} = d, p = GM.player, scene = p.scene, map = scene.map, out = {};
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const until = async f => {for (let i = 0; i < 400 && !f(); i++) await sleep(20); return !!f();};
        const free = (x, y) => map.getWeightByTile(x, y) === GM.W.EMPTY && !map.isBlocked(x, y) && map.isBareGround(x, y);
        let o;
        for (let y = 2; y < map.map.height - 8 && !o; y++)
            for (let x = 2; x < map.map.width - 8 && !o; x++)
                if (Array.from({length: 49}, (_, i) => free(x + i % 7, y + Math.floor(i / 7))).every(Boolean)) o = [x, y];
        const at = (x, y) => map.tileToWorld(o[0] + x, o[1] + y);
        p.updatePos(at(3, 3));
        const mk = (x, y) => new Dummy(scene, at(x, y).x, at(x, y).y).init_runtime({id: 'dummy'});
        const near = mk(4, 3), far = mk(1, 1), away = mk(6, 3);
        const ab = d.DB.ability('combustion');
        out.data = [!!d.DB.particle(ab.nova.particle), [ab.nova.sfxIn, ab.nova.sfxHit].every(k => scene.cache.audio.exists(k)), scene.textures.exists(ab.mark.img), !!ab.hits && ab.w === 5 && ab.cd === 4];

        // 選技能的格線：打不到自己的不畫自己那格，流星雨照舊
        const draws = [], solid = Utility.drawBlock, dash = Utility.drawBlockDashed;
        const self = () => {const {x, y} = p.pos; return draws.some(q => Math.abs(q.x + 16 - x) < 1 && Math.abs(q.y + 16 - y) < 1);};
        Utility.drawBlock = Utility.drawBlockDashed = (g, q) => draws.push(q);
        out.grid = ['combustion', 'fireball', 'meteorshower', 'firewall'].map(id => {
            draws.length = 0; p.learnAbility(id); p.selectAbility(id);
            const n = [self(), draws.length > 8].join();
            if (id === 'combustion') out.clickSelf = p.isInRange(p.pos);
            p.unselectAbility();
            return n;
        }).join(' ');
        [Utility.drawBlock, Utility.drawBlockDashed] = [solid, dash];

        const rows = () => scene.children.list.filter(k => k.nova), fires = () => scene.children.list.filter(k => k.fire);
        const marks = () => scene.children.list.filter(k => k instanceof GroundMark);
        const lights0 = scene.lights.lights.length, marks0 = marks().length, log = [], hits = {}, startSfx = AudioManager.startSfx, cam = scene.cameras.main, shake = cam.shake, seen = {r: [], tint: false, lights: 0, fires: 0};
        AudioManager.startSfx = function (k, ...a) {log.push(k); return startSfx.call(this, k, ...a);};
        let shakes = 0;
        cam.shake = function (...a) {shakes++; return shake.apply(this, a);};
        const spy = (role, k) => {const f = role.takeDamage; role.takeDamage = function (...a) {hits[k] = rows()[0]?.nova.own.radius ?? -1; return f.apply(this, a);};};
        spy(near, 'near'); spy(far, 'far'); spy(away, 'away'); spy(p, 'me');
        const wall = map.isBlocked;
        const [bx, by] = [o[0] + 3, o[1] + 1];
        map.isBlocked = function (x, y) {return (x === bx && y === by) || wall.call(this, x, y);};      // 上面兩格當成牆
        const watch = () => {
            const rs = rows();
            if (rs.length) seen.r.push(rs[0].nova.own.radius);
            if (rs.length && !seen.rows)
            {
                seen.rows = rs.length;
                seen.pipe = rs.every(k => k.pipeline.name === 'Nova');
                seen.depth = [rs.some(k => k.depth < p.depth), rs.some(k => k.depth > p.depth), rs.every((k, i) => !i || k.depth >= rs[i - 1].depth)].join();
                seen.open = [rs[0].nova.open[2], rs[0].nova.open[1], rs.at(-1).nova.open[2]].join();
            }
            if (!rs.length && p.view._baseTint != null) seen.tint = true;
            seen.lights = Math.max(seen.lights, scene.lights.lights.length - lights0);
            seen.fires = Math.max(seen.fires, fires().length);
        };
        scene.events.on('update', watch);
        const rnd = Math.random;
        Math.random = () => rnd() * 0.5;        // 必中
        out.cast = await p.useAb(near, 'combustion', near.pos);
        Math.random = rnd;
        await until(() => !rows().length);
        out.tintBack = p.view._baseTint == null;
        out.hits = hits;
        out.seen = {...seen, r: undefined};
        out.grow = seen.r.length > 2 && seen.r.every((v, i) => !i || v >= seen.r[i - 1]);
        out.burn = [near, far, away].map(e => e.actives.some(x => x.id === 'burn')).join();
        out.sfx = log.filter(k => k.startsWith('nova')).join();
        out.shakes = shakes;
        const ms = marks().slice(marks0);
        out.marks = ms.length > 2 && ms.length < 25 && ms.every(m => map.worldToTile(m.x, m.y).join() !== `${bx},${by}`);
        out.gone = await until(() => !rows().length && !fires().length && scene.lights.lights.length === lights0);
        map.isBlocked = wall;

        // 沒打中：不扣血、不竄火柱
        seen.fires = 0;
        p.coms.ability._abilities.combustion.remain = 0;
        near.clearEffs?.();
        const calc = p.getTotalStats;
        p.getTotalStats = function (...a) {return {...calc.apply(this, a), [GM.ACC]: -9};};
        await p.useAb(near, 'combustion', near.pos);
        delete p.getTotalStats; p.getTotalStats = calc;
        await until(() => !rows().length);
        out.miss = seen.fires;

        // 範圍內沒人：照放、進冷卻
        [near, far].forEach(e => e.updatePos(at(6, e === near ? 0 : 6)));
        p.coms.ability._abilities.combustion.remain = 0;
        seen.rows = 0;
        out.empty = [await p.useAb(null, 'combustion', at(4, 4)), seen.rows > 0, p.coms.ability._abilities.combustion.remain].join();
        scene.events.off('update', watch);
        AudioManager.startSfx = startSfx;
        delete cam.shake;
        near.updatePos(at(4, 3)); far.updatePos(at(2, 1));
        window.__n = {near, at: at(3, 3), cd: () => {p.coms.ability._abilities.combustion.remain = 0;}};
        return out;
    });
    t.eq('粒子、音效、焦痕圖都在，範圍跟冷卻沒動', JSON.stringify(r.data), '[true,true,true,true]');
    t.eq('格線：燃燒術、火球不畫自己那格，流星雨、火牆照舊', r.grid, 'false,true false,true true,true true,true');
    t.check('點自己那格照樣能放', r.clickSelf);
    t.check('放得出來', r.cast);
    t.check('聚氣時身體泛紅、之後還原', r.seen.tint && r.tintBack);
    t.check('火浪一直往外', r.grow);
    t.check('用 Nova pipeline 一排排畫', r.seen.pipe && r.seen.rows === 20, JSON.stringify(r.seen));
    t.eq('有的在人後面、有的在人前面、越下面越前面', r.seen.depth, 'true,true,true');
    t.eq('牆那格不燒、旁邊照燒', r.seen.open, '0,1,1');
    t.check('近的先中、遠的後中，範圍外跟自己不中', r.hits.near > 0 && r.hits.far > r.hits.near && !('away' in r.hits) && !('me' in r.hits), JSON.stringify(r.hits));
    t.eq('中的人都燃燒', r.burn, 'true,true,false');
    t.eq('兩個人各一組火柱(前後兩片)', r.seen.fires, 4);
    t.eq('吸氣、悶爆各一聲', r.sfx, 'nova-in,nova');
    t.eq('震一次、一盞燈', [r.shakes, r.seen.lights].join(), '1,1');
    t.check('零散焦痕、不留在牆上', r.marks);
    t.check('播完全部清掉', r.gone);
    t.eq('沒打中不竄火柱', r.miss, 0);
    t.eq('沒人也能放、進冷卻', r.empty, 'true,true,4');

    if (process.env.SHOT)
    {
        for (const night of [false, true])
        {
            await t.eval(async (d, night) => {
                const s = d.GM.player.scene, m = window.__n;
                m.cd();
                s.children.list.filter(k => k.constructor.name === 'GroundMark' || k.constructor.name === '_GroundMark').forEach(k => k.destroy());
                if (night) s.lights.setAmbientColor(0x303048);
                s.cameras.main.stopFollow(); s.cameras.main.setZoom(2.5).centerOn(m.at.x, m.at.y - 10);
                d.game.scene.getScene('UI').cameras.main.setVisible(false);
                await new Promise(res => setTimeout(res, 1500));
                s.tweens.timeScale = 0.15;
                window.__cast = d.GM.player.useAb(m.near, 'combustion', m.near.pos);
            }, night);
            for (let i = 0; i < 16; i++)
            {
                await t.page.screenshot({path: `${process.env.SHOT}/${night ? 'n' : 'd'}${String(i).padStart(2, '0')}.png`});
                await new Promise(res => setTimeout(res, 250));
            }
            await t.eval(d => {d.GM.player.scene.tweens.timeScale = 1; return window.__cast;});
        }
    }

    // 放到一半換地圖：不報錯
    await t.eval(async d => {
        const {default: Nova} = await import('/src/core/nova.js');
        const p = d.GM.player, n = window.__nova = new Nova(p.scene, p, d.DB.ability('combustion').nova);
        await n.charge(50);
        n.blast(5, 5, () => true);
        n.burn([{gx: 0, gy: 0, x: p.pos.x, y: p.pos.y}]);
    });
    await t.gotoMap('m_00_00/house-01');
    t.check('換地圖：清掉了', await t.eval(() => window.__nova.dead && !window.__nova.rows.length && !window.__nova.walls.size));
});
