// 區域特效的整片設定 fx.zone（src/core/zonefx.js）：毒霧分排深度、牆壁格不冒、由內往外、最後一回合變淡、結束清乾淨；火牆：shader 高火牆(core/firewall.js)前後兩排、斷開、竄高、變矮、三盞燈、焦痕；暴風雪：5×5、直立漩渦(core/vortex.js)、底部白霧、風聲、室內禁用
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

        // 火牆：中心右邊那格是牆＝斷成兩段，每段前後兩片
        const {GroundMark} = await import('/src/misc/effs.js');
        const {fireRuns} = await import('/src/core/firewall.js');
        const wx = c.x + GM.TILE_W, FW = d.DB.fx('firewall').zone;
        map.canPlaceZoneCell = function (pt, ...a) {return pt.x === wx && pt.y === c.y ? false : can.call(this, pt, ...a);};
        const w = make('firewall'), wf = Object.values(w.coms).map(x => x._fx).find(Boolean), fire = wf.fire;
        map.canPlaceZoneCell = can;
        const g = x => fire.cells.find(k => k.gx === x).g;
        out.fireSheets = fire.sheets.map(k => [k.fire.side, k.fire.cells.length, k.depth - c.y, k.pipeline.name].join()).join('|');
        out.fireNoPic = wf.cells.every(k => !k.fx);
        let peak = 0, order = null;
        const watch = () => {peak = Math.max(peak, g(0)); if (!order && g(0) > 0) order = g(-2) === 0;};
        scene.events.on('update', watch);
        await w.playSpawn();
        scene.events.off('update', watch);
        out.fireGrow = [order, peak > 1.1, fire.cells.every(k => k.g === 1)];
        // 站在火裡的人：後排在他後面、前排在前面
        const back0 = p.pos;
        p.updatePos({x: c.x, y: c.y});
        out.between = fire.sheets.filter(k => k.fire.cells.some(q => q.gx === 0)).map(k => [k.fire.side, k.depth < p.depth].join(':')).join();
        p.updatePos({x: back0.x, y: back0.y});
        const ember = wf.parts[0].emitter, seen = new Set();
        for (let i = 0; i < 1500; i++) seen.add(Math.round((ember.emitZones[0].source.getRandomPoint({}).x + ember.x - c.x) / GM.TILE_W) + 0);
        out.fireEmber = [wf.parts.length, ember.depth - c.y, seen.has(1), seen.size];
        await until(() => wf.lights.every(l => Math.abs(l.intensity - FW.light.i) < 0.001));
        out.fireLights = [wf.lights.map(l => l.x - c.x).join(), wf.lights.every(l => l.flicker), wf.lights.every(l => Math.abs(l.intensity - FW.light.i) < 0.001)];
        w.playTick(-1, 0);
        out.lick = [await until(() => g(-1) > 1.3), g(-2), await until(() => g(-1) === 1)];
        w._updateTime(); w._updateTime();
        const full = fire.st.level;
        w._updateTime();
        out.fireLow = [full, await until(() => Math.abs(fire.st.level - FW.fade) < 0.001 && wf.lights.every(l => Math.abs(l.intensity - FW.light.i * FW.fade) < 0.001))];
        const marks = () => scene.children.list.filter(k => k instanceof GroundMark);
        const m0 = marks().length;
        w._updateTime();
        const ms = marks().slice(m0);
        out.fireMarks = [ms.length, ms.every(k => k.list.length === 2 && k.x !== wx)];
        out.fireGone = [await until(() => !w.scene), fire.sheets.length, scene.lights.lights.length - lights0];
        for (let i = 0; i < 5; i++) d.TimeSystem.emit(1);
        out.marksGone = await until(() => marks().length === m0);
        // 長到一半被移除、直的一排一段、超過 16 格切開
        const w2 = make('firewall'), f2 = Object.values(w2.coms).map(x => x._fx).find(Boolean);
        w2.playSpawn();
        await sleep(80);
        w2._remove();
        out.fireEarly = [f2.fire.sheets.length, scene.lights.lights.length - lights0];
        out.runs = [[0, 1, 2, 3, 4].map(gy => ({gx: 0, gy})), Array.from({length: 20}, (_, gx) => ({gx, gy: 0}))].map(k => fireRuns(k).map(q => q.length).join()).join('|');

        // 暴風雪：5×5、直立漩渦、風聲
        const {default: AudioManager} = await import('/src/manager/audio.js');
        const loops = () => Object.keys(AudioManager._loops).join(), lv = () => AudioManager._loops.gale?.s.volume / AudioManager.sfxVolume;
        p.updatePos({x: c.x - 5 * GM.TILE_W, y: c.y});
        const b = make('blizzard'), bx = Object.values(b.coms).map(x => x._fx).find(Boolean);
        out.square = [bx.cells.length, b.hasCell(2, 2), b.hasCell(-2, -2)];
        const bs = b.playSpawn(), v = bx.vortex, vc = d.DB.fx('blizzard').zone;
        const shown = () => v.ps.filter(k => k.on && k.im.visible && k.im.alpha > 0.02);
        out.thin = v._wide() < 0.2;
        await bs;
        out.opened = v.st.open === 1;
        out.bare = bx.cells.every(k => !k.fx) && !v.ring;
        await sleep(300);
        out.vrows = v.rows.map(k => [k.box.depth - c.y, k.g.depth - k.box.depth]).join('|');
        out.inRow = shown().every(k => k.im.parentContainer === v.rows[k.row].box);
        out.glit = [v.ps.every(k => k.im.pipeline.name === 'Light2D'), v.rows.some(k => k.g.pipeline?.name === 'Light2D')];
        const R = vc.vortex, rx = 80 * 1.2, ry = 80;
        out.span = shown().every(k => Math.abs(k.im.x - c.x) <= rx && k.im.y <= c.y + ry + 16 && k.im.y >= c.y - ry - R.h * 1.4);
        out.tall = Math.min(...shown().map(k => k.im.y)) < c.y - R.h;
        const ring = [0, Math.PI / 2].map(a => v._at({r: 1, oy: 0}, a, 0));
        out.flat = Math.round((ring[1].y - c.y) / (ring[0].x - c.x) * 100) / 100 === R.flat;
        // 繞圈：同一條弧線會跑到圈心的前面跟後面，兩邊的排不一樣
        out.around = [Math.PI / 2, -Math.PI / 2].map(a => v._at({...v.arcs[0], r: 1, oy: 0}, a, 50).row - v.half).join();
        out.drawn = v.rows.filter(k => k.g.commandBuffer.length > 0).length;
        // 底部的霧：毒霧的圖、每排都有、四個角落的格子也有、不超出範圍
        const fog = v.ps.filter(k => k.kind === 'fog' && k.on);
        const inCell = (x, y) => fog.some(k => Math.abs(k.im.x - c.x - x * 32) <= 16 && Math.abs(k.im.y - 2 - c.y - y * 32) <= 16);
        out.fog = [fog.length === R.fog, new Set(fog.map(k => k.row)).size, fog.every(k => k.im.texture.key === d.DB.particle('poison-mist').img && k.im.alpha <= 0.4)];
        out.corner = [[-2, -2], [2, -2], [-2, 2], [2, 2]].every(([x, y]) => inCell(x, y));
        out.fogIn = fog.every(k => Math.abs(k.im.x - c.x) <= 80 && Math.abs(k.im.y - 2 - c.y) <= 80);
        const f0 = fog.map(k => [k, k.a, k.t]);
        const sp = v.arcs.filter(k => k.on).map(k => [k, k.a, k.t]);
        await sleep(60);
        out.turn = sp.filter(([k, a, t]) => k.t > t).every(([k, a]) => k.a > a);
        out.fogTurn = f0.filter(([k, a, t]) => k.t > t).every(([k, a]) => k.a > a && k.w < 0.5);
        const w0 = v._wide();
        b.playTick(0, 0);
        await sleep(100);
        out.steady = v._wide() === w0;
        out.loop = [loops(), await until(() => Math.abs(lv() - vc.sfx.vol) < 0.01)];
        const b2 = make('blizzard');            // 第二個：聲音不疊
        b2.playSpawn();
        await sleep(300);
        out.loop2 = [loops(), Math.abs(lv() - vc.sfx.vol) < 0.01, AudioManager._loops.gale.hs.size];
        b2._remove();
        out.loop3 = [loops(), AudioManager._loops.gale.hs.size];
        b._updateTime();
        b._updateTime();
        out.weak = await until(() => Math.abs(v.st.weak - vc.fade) < 0.001 && Math.abs(v.ps.filter(k => k.on).length - v.ps.length * vc.fade) <= 4);
        out.soft = await until(() => Math.abs(lv() - vc.sfx.vol * vc.fade) < 0.01);
        b._updateTime();
        out.flung = await until(() => v.st.out > 0.3 && v._wide() > 1.1);
        out.bgone = await until(() => !b.scene);
        out.bclean = [v.ps.length, v.arcs.length, v.rows.length, scene.lights.lights.length - lights0, loops()];

        // 瞄準預覽的格子跟實際一致；流星雨、暴風雪室外能用
        const ab = p.coms.ability;
        p.learnAbility('blizzard'); p.learnAbility('meteorshower'); p.learnAbility('poisonmist');
        ab._ability = d.DB.ability('blizzard');
        out.aim = ab._zoneCells(c).length;
        ab._ability = d.DB.ability('poisonmist');
        out.aimMist = ab._zoneCells(c).length;
        ab._ability = null;
        out.outdoor = ['blizzard', 'meteorshower', 'poisonmist'].map(id => p.canUseAb(id));
        p.setSlot(0, 'blizzard');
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
    t.eq('火牆：牆壁斷成兩段、每段前後兩片、深度', r.fireSheets, 'back,3,-17,Fire|front,3,1,Fire|back,1,-17,Fire|front,1,1,Fire');
    t.check('火牆：不畫格子圖', r.fireNoPic);
    t.eq('火牆：中間先竄、衝過頭再落回 1', JSON.stringify(r.fireGrow), '[true,true,true]');
    t.eq('火牆：人夾在前後排中間', r.between, 'back:true,front:false');
    t.eq('火牆：火星一排一個 emitter、牆壁格不冒、其他 4 格都有', JSON.stringify(r.fireEmber), '[1,1,false,4]');
    t.eq('火牆：三盞燈沿著牆排、會抖、亮到設定值', JSON.stringify(r.fireLights), JSON.stringify(['-64,0,64', true, true]));
    t.eq('火牆：燒到人那格竄高再落回、最外側不動', JSON.stringify(r.lick), '[true,1,true]');
    t.eq('火牆：剩最後 1 回合才變矮、燈變暗', JSON.stringify(r.fireLow), '[1,true]');
    t.eq('火牆：結束每格留焦痕＋餘燼、牆壁格沒有', JSON.stringify(r.fireMarks), '[4,true]');
    t.eq('火牆：到期銷毀、火跟燈都清掉', JSON.stringify(r.fireGone), '[true,0,0]');
    t.check('焦痕 5 回合後消失', r.marksGone);
    t.eq('火牆：長到一半移除也清乾淨', JSON.stringify(r.fireEarly), '[0,0]');
    t.eq('火牆：直的一排一段、太長切開', r.runs, '1,1,1,1,1|16,4');
    t.eq('暴風雪：5×5＝25 格，四角都有', JSON.stringify(r.square), '[25,true,true]');
    t.check('漩渦：從細柱開始、撐開到整片', r.thin && r.opened);
    t.check('地上沒有結霜、沒有圓環', r.bare);
    t.eq('漩渦：一排一組、深度＝那排中心 +1', r.vrows, '-63,0|-31,0|1,0|33,0|65,0');
    t.check('漩渦：每片都在自己那排', r.inRow);
    t.eq('雪點、雪煙吃光照，弧線自己亮', JSON.stringify(r.glit), '[true,false]');
    t.check('漩渦：不超出圓柱範圍、高過 vortex.h', r.span && r.tall);
    t.check('圈圈的高／寬＝vortex.flat', r.flat);
    t.eq('弧線繞到前後不同排、每排都有畫', JSON.stringify([r.around, r.drawn]), '["2,-2",5]');
    t.check('一直往同一邊轉', r.turn);
    t.check('底部的霧：四個角落都有、中心不超出範圍', r.corner && r.fogIn);
    t.eq('底部的霧：數量、五排都有、毒霧的圖和濃度', JSON.stringify(r.fog), '[true,5,true]');
    t.check('霧同方向、轉得比弧線慢', r.fogTurn);
    t.check('有人受傷：漩渦不變', r.steady);
    t.eq('風聲：循環接上到設定的音量', JSON.stringify(r.loop), '["gale",true]');
    t.eq('兩個暴風雪只播一份、不變大聲，少一個還在', JSON.stringify([r.loop2, r.loop3]), '[["gale",true,2],["gale",1]]');
    t.check('剩最後 1 回合：雪變少、風聲變小', r.weak && r.soft);
    t.check('結束：往外甩散', r.flung);
    t.check('暴風雪到期銷毀', r.bgone);
    t.eq('漩渦、燈、風聲都清掉', JSON.stringify(r.bclean), '[0,0,0,0,""]');
    t.eq('瞄準預覽：暴風雪、毒霧都是 25 格', JSON.stringify([r.aim, r.aimMist]), '[25,25]');
    t.eq('室外都能用', JSON.stringify(r.outdoor), '[true,true,true]');

    await t.eval(async d => {
        const {default: HazardZone} = await import('/src/items/hazardzone.js');
        const p = d.GM.player;
        new HazardZone(p.scene, p.x, p.y).init_runtime({...d.DB.ability('blizzard')}, p).playSpawn();
    });
    await t.gotoMap('m_00_00/trump-inn-f1');
    t.eq('換地圖：風聲停掉', await t.eval(async () => Object.keys((await import('/src/manager/audio.js')).default._loops).join()), '');
    const n = await t.eval(async d => {
        const p = d.GM.player, main = d.Ui.get(d.UI.TAG.MAIN), msg = d.Ui.get(d.UI.TAG.MESSAGE);
        const slot = main.$type('abslot').find(s => s.id === 'blizzard'), out = {};
        out.use = ['blizzard', 'meteorshower', 'poisonmist'].map(id => p.canUseAb(id));
        out.gray = slot._disabled.fillAlpha;
        const infos = d.Ui.get(d.UI.TAG.INFO), des = [];
        infos.ifAbility(slot);
        infos.getAllChildren().forEach(k => {if (typeof k.text === 'string') des.push(k.text);});
        out.info = des.some(s => s.includes('只能在室外使用')) && des.some(s => s.includes('方格暴風雪'));
        const said = [], push = msg.push;
        msg.push = m => {said.push(m);};
        slot.toggle();
        msg.push = push;
        out.said = said;
        out.sta = p.sta === d.GM.ST.ABILITY;
        out.cast = await p.useAb(null, 'blizzard', {x: p.x + 32, y: p.y});
        return out;
    });
    t.eq('室內：暴風雪、流星雨不能用，毒霧可以', JSON.stringify(n.use), '[false,false,true]');
    t.check('資訊框：寫只能在室外使用、方格大小', n.info);
    t.eq('室內：圖示變灰', n.gray, 0.5);
    t.eq('室內：點了跳訊息、不進瞄準', JSON.stringify([n.said, n.sta]), JSON.stringify([['室內不能使用'], false]));
    t.eq('室內：直接施放也擋', n.cast, false);
});
