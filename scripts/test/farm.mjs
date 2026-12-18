// 種菜（com_farm.js、usage plot、item.json grow）：播種、澆水（澆水器拿在手上、水瓶不行）、照種植時間每 24h 一輪、補算、施肥、收成、觀察狀態、存讀；node scripts/test/farm.mjs
import {run} from './harness.mjs'

const has = (t, id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
// 在玩家旁邊建一格種植格（還沒有 prefab：借鍋子的外觀，usage 照 type＝plot）
const mkPlot = t => t.eval(d => {
    const scene = d.game.scene.getScene('GameScene');
    const cls = d.objs().find(g => g.isFixture).constructor.of('plot');
    const p = d.GM.player;
    window.__plot = new cls(scene, p.x + 32, p.y).init_runtime({id:'pot'});
    return window.__plot.usage;
});
const plot = (t, fn, ...args) => t.eval((d, src, ...a) => (0, eval)(src)(d, window.__plot, ...a), fn.toString(), ...args);
const inc = (t, m) => t.eval(async (d, m) => {await d.TimeSystem.inc(m);}, m);

run('種菜', async t => {
    await t.newGame();
    t.eq('建出種植格（usage plot）', await mkPlot(t), 'plot');
    t.eq('有 farm 能力', await plot(t, (d, o) => o.caps.join()), 'farm');
    t.eq('空的：farm＝null', await plot(t, (d, o) => o.farm), null);
    t.eq('觀察：空的', await plot(t, (d, o) => o.farmStatus().join('|')), '空的，可以播種');

    t.eq('沒種子播不了', await plot(t, (d, o) => o.sow(d.GM.player, 'seed_carrot')), false);
    t.eq('不是種子播不了', await plot(t, (d, o) => o.sow(d.GM.player, 'wood')), false);
    await t.give('seed_carrot', 2);
    const use = (act, ...a) => t.eval(async (d, act, a) => {
        const p = d.GM.player, o = window.__plot, am = p._coms.anim, calls = [], play = am._play.bind(am);
        const real = p.anim_play;
        p.anim_play = (id, pt) => {calls.push(id); return real(id, pt);};
        const n = id => p.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id = a[0] ?? 'fertilizer', n0 = n(id);
        const w = o[act](p, ...a);
        await new Promise(r => setTimeout(r, 60));
        const during = [p.view._holdId, n(id) - n0, p.sta, p.view._held?.length];
        const twice = await o[act](p, ...a);
        const ok = await w;
        p.anim_play = real;
        return JSON.stringify({ok, calls, during, twice, after: [p.view._holdId, n(id) - n0, p.sta]});
    }, act, a);
    t.eq('播種：拿種子袋播 sow、hit 前不扣、鎖住操作、做完扣 1 放下', await use('sow', 'seed_carrot'),
        JSON.stringify({ok: true, calls: ['sow'], during: ['seed_carrot', 0, 'action', 1], twice: false, after: [null, -1, 'idle']}));
    t.eq('種子 -1', await has(t, 'seed_carrot'), 1);
    t.eq('狀態 grow 0、還沒澆', await plot(t, (d, o) => `${o.farm.seed}:${o.farm.grow}:${o.farm.wet}`), 'seed_carrot:0:false');
    t.eq('有東西了不能再播', await plot(t, (d, o) => o.sow(d.GM.player, 'seed_carrot')), false);
    t.eq('觀察：長大中、需要澆水、可以施肥', await plot(t, (d, o) => o.farmStatus().join('|')), '蘿蔔：生長 0／3 天|需要澆水|可以施肥');

    t.eq('沒澆水器澆不了', await plot(t, (d, o) => o.water(d.GM.player)), false);
    await t.give('bottle', 1);
    t.eq('水瓶不能澆花', await plot(t, (d, o) => o.water(d.GM.player)), false);
    await t.give('watering-can', 1);
    const held = await plot(t, async (d, o) => {
        const p = d.GM.player, w = o.water(p);
        await new Promise(r => setTimeout(r, 200));
        const during = p.view._holdId;
        const ok = await w;
        return [ok, during, p.view._holdId];
    });
    t.eq('有澆水器（新的＝dft 20 格）就能澆', held[0], true);
    t.eq('澆的時候澆水器拿在手上、澆完放回去', `${held[1]}|${held[2]}`, 'watering-can|null');
    const can = t => t.eval(d => d.GM.player.queryItem(i => i.id === 'watering-can')[0].capacity);
    t.eq('澆水器 20→19', await can(t), 19);
    t.eq('水瓶沒被扣', await t.eval(d => d.GM.player.queryItem(i => i.id === 'bottle')[0].capacity ?? 'full'), 'full');
    t.eq('土濕了', await plot(t, (d, o) => o.farm.wet), true);
    t.eq('同一輪再澆＝不扣水', await plot(t, (d, o) => o.water(d.GM.player)), false);
    t.eq('澆水器還是 19', await can(t), 19);
    t.eq('觀察：已澆水、還有 24 小時', await plot(t, (d, o) => o.farmStatus()[1]), '已澆水（還有 24 小時長大）');

    await inc(t, 1439);
    t.eq('種下後 23:59：還是第 0 輪、沒長', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}`), '0:0');
    await inc(t, 1);
    t.eq('滿 24 小時：長 1 天、土乾了', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}:${o.farm.wet}`), '1:1:false');
    await inc(t, 1440);
    t.eq('這輪沒澆：不長', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}`), '2:1');

    t.eq('施肥：沒肥料', await plot(t, (d, o) => o.fert(d.GM.player)), false);
    await t.give('fertilizer', 2);
    t.eq('施肥 hit 前被打斷：沒施、肥料不扣、放下、解鎖', await plot(t, async (d, o) => {
        const p = d.GM.player, w = o.fert(p);
        await new Promise(r => setTimeout(r, 60));
        p._coms.anim._stop();
        return JSON.stringify([await w, o.farm.fert, p.queryItem(i => i.id === 'fertilizer')[0].count, p.view._holdId, p.sta]);
    }), '[false,false,2,null,"idle"]');
    t.eq('施肥：拿肥料播 fert、hit 前不扣、做完扣 1 放下', await use('fert'),
        JSON.stringify({ok: true, calls: ['fert'], during: ['fertilizer', 0, 'action', 1], twice: false, after: [null, -1, 'idle']}));
    t.eq('肥料 -1', await has(t, 'fertilizer'), 1);
    t.eq('一格只能施一次', await plot(t, (d, o) => o.fert(d.GM.player)), false);

    t.eq('還沒熟不能收', await plot(t, (d, o) => o.reap(d.GM.player)), false);
    await plot(t, (d, o) => o.water(d.GM.player));
    await inc(t, 1440);
    await plot(t, (d, o) => o.water(d.GM.player));
    await inc(t, 1440);
    t.eq('澆兩輪：長到 3／3', await plot(t, (d, o) => `${o.farm.grow}:${o.farm.ripe}`), '3:true');
    t.eq('觀察：成熟', await plot(t, (d, o) => o.farmStatus().join('|')), '蘿蔔 成熟了，可以收成');
    t.eq('成熟了不用澆水', await plot(t, (d, o) => o.water(d.GM.player)), false);
    t.eq('成熟了不能施肥', await t.eval(d => window.__plot.fert(d.GM.player)), false);

    const c0 = await has(t, 'carrot');
    t.eq('收成：劍先收起來、空手播 reap、hit 前還在田裡、做完劍拿回來', await plot(t, async (d, o) => {
        const p = d.GM.player, eqs = p.bb.equips, saved = [...eqs], play = p.anim_play, calls = [];
        const wear = list => {eqs.length = 0; eqs.push(...list); p.setDirty(); p.emit(d.GM.EVT.UPDATEEQUIP);};
        const armed = () => p.view._equips.some(s => s.parentContainer === p.view._nodes.wristF);
        wear([{id: 'dagger-1', count: 1}]);
        p.anim_play = (id, pt) => {calls.push(id); return play(id, pt);};
        const out = [armed()], w = o.reap(p);
        await new Promise(r => setTimeout(r, 60));
        out.push(armed(), p.view.wrist === p.view._nodes.wristF, !!o.farm, p.sta);
        out.push(await w, armed(), p.sta, calls.join());
        p.anim_play = play;
        wear(saved);
        return JSON.stringify(out);
    }), '[true,false,true,true,"action",true,true,"idle","reap"]');
    t.eq('蘿蔔 +3（2＋施肥 1）', await has(t, 'carrot'), c0 + 3);
    t.eq('收完格子空了', await plot(t, (d, o) => o.farm), null);
    t.eq('空格存 farm:null（蓋掉舊狀態）', await plot(t, (d, o) => JSON.stringify(o._coms.farm.save())), '{"farm":null}');

    // 不在地圖時：讀檔補算，只補有澆的那輪
    const off = await plot(t, (d, o) => {
        const now = d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
        o._coms.farm.load({farm:{seed:'seed_potato', at:now - 3*1440 - 10, grow:0, water:0, fert:false, round:0}});
        return `${o.farm.round}:${o.farm.grow}:${o.farm.wet}`;
    });
    t.eq('離開三輪、只澆了第 0 輪：回來只長 1', off, '3:1:false');
    const saved = await plot(t, (d, o) => JSON.stringify(o._coms.farm.save()));
    t.check('存檔有 seed／at／grow／round', /"seed":"seed_potato".*"grow":1.*"round":3/.test(saved), saved);
    t.eq('種子 id 不見了（mod 拿掉）＝空格', await plot(t, (d, o) => {
        o._coms.farm._s = null;
        o._coms.farm.load({farm:{seed:'no_such_seed', at:0, grow:0, water:-1, fert:false, round:0}});
        return o.farm;
    }), null);

    // 除錯 grow
    await t.give('seed_tomato', 1);
    await plot(t, (d, o) => o.sow(d.GM.player, 'seed_tomato'));
    t.eq('除錯 farmGrow(99)：直接成熟（不超過 days）', await plot(t, (d, o) => {o.farmGrow(99); return `${o.farm.grow}:${o.farm.ripe}`;}), '5:true');
    t.eq('成熟：作物圖＝最後一張', await plot(t, (d, o) => o._coms.farm._cropKey), 'tomato-mature');
    t.eq('成熟：左鍵沒有動作、選單只有收成', await plot(t, (d, o) => `${o.act}|${Object.keys(o._acts).filter(k => o._acts[k] === d.GM.EN)}`), 'undefined|reap');
    const tm0 = await has(t, 'tomato');
    await plot(t, async (d, o) => {await o.aEmit(d.GM.REAP, d.GM.player);});
    t.eq('走過去收成：番茄 +3', await has(t, 'tomato'), tm0 + 3);
    t.eq('收完：作物圖拿掉', await plot(t, (d, o) => o._coms.farm._cropKey), null);

    // 互動：左鍵動作、播種模式（包包只亮種子）
    t.eq('空的：左鍵沒有動作、選單只有播種', await plot(t, (d, o) => `${o.act}|${Object.keys(o._acts).filter(k => o._acts[k] === d.GM.EN)}`), 'undefined|sow');
    await t.give('wood', 1);
    const mode = await plot(t, async (d, o) => {
        await o.aEmit(d.GM.SOW, d.GM.player);
        const inv = d.Ui.get(d.UI.TAG.INV), slots = [];
        inv._bag.loop(s => s && slots.push(s));
        const en = id => slots.find(s => s.id === id)?.enabled;
        return [d.Ui.mode === d.UI.MODE.SOW, d.Ui.modeData === o, inv.isOpen, en('seed_carrot'), en('wood')];
    });
    t.eq('播種：開包包、SOW 模式帶著這格', mode.slice(0, 3).join(), 'true,true,true');
    t.eq('播種：種子亮、木頭不亮', mode.slice(3).join(), 'true,false');
    await plot(t, (d, o) => {
        const inv = d.Ui.get(d.UI.TAG.INV), slots = [];
        inv._bag.loop(s => s && slots.push(s));
        slots.find(s => s.id === 'wood').sow();
    });
    t.eq('點木頭：沒反應、還在播種模式', await plot(t, (d, o) => `${o.farm}:${d.Ui.mode === d.UI.MODE.SOW}`), 'null:true');
    const sowed = await plot(t, async (d, o) => {
        const inv = d.Ui.get(d.UI.TAG.INV), slots = [];
        inv._bag.loop(s => s && slots.push(s));
        const w = slots.find(s => s.id === 'seed_carrot').sow();
        const closed = !inv.isOpen && !o.farm;
        await w;
        return [closed, o.farm?.seed, inv.isOpen, d.Ui.mode === d.UI.MODE.NORMAL, d.Ui.modeData];
    });
    t.eq('點種子：包包先關、播完種下、回一般模式', sowed.join(), 'true,seed_carrot,false,true,');
    t.eq('剛種：作物圖＝第一張（芽）', await plot(t, (d, o) => o._coms.farm._cropKey), 'carrot-sprout');
    t.eq('剛種：左鍵沒有動作、選單有澆水＋施肥', await plot(t, (d, o) => `${o.act}|${Object.keys(o._acts).filter(k => o._acts[k] === d.GM.EN)}`), 'undefined|water,fert');
    t.eq('前面用掉 3 格', await can(t), 17);
    await t.eval(d => {d.GM.player.queryItem(i => i.id === 'watering-can')[0].capacity = 0;});
    t.eq('澆水器空的澆不了', await plot(t, (d, o) => o.water(d.GM.player)), false);
    await t.eval(d => {d.GM.player.queryItem(i => i.id === 'watering-can')[0].capacity = 10;});
    await plot(t, async (d, o) => {await o.aEmit(d.GM.WATER, d.GM.player);});
    t.eq('澆過：左鍵沒有動作、選單剩施肥', await plot(t, (d, o) => `${o.act}|${Object.keys(o._acts).filter(k => o._acts[k] === d.GM.EN)}`), 'undefined|fert');
    await plot(t, (d, o) => o.farmGrow(2));
    t.eq('長 2／3 天：作物圖＝第二張（小苗）', await plot(t, (d, o) => o._coms.farm._cropKey), 'carrot-growing');

    // 村子的田（Tiled field-01）
    const fields = await t.eval(d => d.objs().filter(g => g.bb?.prefab === 'field-01').map(g => `${g.x},${g.y}`));
    t.eq('村子菜園有 6 格田', fields.length, 6);
    const f0 = await t.eval(d => {
        const f = d.objs().find(g => g.usage === 'plot' && g.x === 1200 && g.y === 1216);
        window.__plot = f;
        const m = d.game.scene.getScene('GameScene').map;
        return [!!f, f?.caps.join(), Object.keys(f?._acts ?? {}).filter(k => f._acts[k] === d.GM.EN).sort().join(), m.getWeight({x:1200, y:1232}), f?.bb.prefab];
    });
    t.eq('田：錨點在格子上緣中間、能力 farm、可觀察／播種、不能撿', f0.slice(0, 3).join('|'), 'true|farm|observe,sow');
    t.check('站在田上的角色排在田前面（depth 比田大）', await t.eval(d => {
        const p = d.GM.player, f = window.__plot, x0 = p.x, y0 = p.y;
        if(!f) {return false;}
        p.x = 1200; p.y = 1232; p.updateDepth();
        const ok = p.depth > f.depth;
        p.x = x0; p.y = y0; p.updateDepth();
        return ok;
    }), '');
    t.check('田可以走過去（weight 不是牆）', f0[3] > 0 && f0[3] < 1000, String(f0[3]));
    // 左鍵田、井：走到旁邊就停，不做事、不開面板
    const walk = usage => t.eval(async (d, usage) => {
        const p = d.GM.player, o = usage === 'well' ? d.objs().find(g => g.usage === 'well') : window.__plot;
        const g = o.posG, m = p.scene.map, old = p.pos, emits = [], real = o.aEmit;
        const put = q => {p.removeWeight(); p.x = q.x; p.y = q.y; p.addWeight(); p.updateDepth();};
        const far = [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [0, 3]].map(([x, y]) => ({x: g.x + x*32, y: g.y + y*32})).find(q => m.isStandable(q));
        put(far);
        o.aEmit = (...a) => {emits.push(a[0]); return real.call(o, ...a);};
        const at0 = p.isAt(o);
        p.cmd({ent: o});
        for (let i = 0; i < 100 && !(p.isAt(o) && p.sta === d.GM.ST.IDLE); i++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 300));
        const stop = p.pos;
        p.cmd({ent: o});
        await new Promise(r => setTimeout(r, 300));
        const open = ['INV', 'OBSERVE', 'OPTION'].filter(k => d.Ui.get(d.UI.TAG[k])?.isOpen);
        const out = [o.act ?? null, at0, p.isAt(o) && p.x === stop.x && p.y === stop.y, p.sta, emits.length, open.join(), d.Ui.mode === d.UI.MODE.NORMAL];
        delete o.aEmit;
        put(old);
        return JSON.stringify(out);
    }, usage);
    t.eq('左鍵田：只走過去，再點也沒事', await walk('plot'), '[null,false,true,"idle",0,"",true]');
    t.eq('左鍵井：只走過去，再點也沒事', await walk('well'), '[null,false,true,"idle",0,"",true]');
    t.eq('井：右鍵照樣能喝水、裝水', await t.eval(d => {const w = d.objs().find(g => g.usage === 'well'); return [d.GM.DRINK, d.GM.FILL].map(k => w._acts[k] === d.GM.EN).join();}), 'true,true');
    const obs = await plot(t, (d, o) => {
        const ui = d.Ui.get(d.UI.TAG.OBSERVE);
        ui.show(o);
        const texts = ui.getAllChildren().map(c => c.text).filter(Boolean).join('|');
        ui.close();
        return texts;
    });
    t.check('觀察田：名字＋說明＋狀態', obs.includes('田') && obs.includes('空的，可以播種'), obs);
    await t.give('seed_potato', 1);
    await plot(t, async (d, o) => {await o.sow(d.GM.player, 'seed_potato'); await o.water(d.GM.player);});
    t.check('澆過的田：土染暗（沒有 wet 零件的頂替）', await plot(t, (d, o) => o.partsWhere(() => true)[0].list[0].isTinted), '');
    const before = await plot(t, (d, o) => JSON.stringify({seed:o.farm.seed, grow:o.farm.grow, water:o.farm.water}));
    await t.gotoMap('m_04x05/house-02');
    await t.gotoMap('m/m_04x05');
    const after = await t.eval(d => {
        const f = d.objs().find(g => g.usage === 'plot' && g.x === 1200 && g.y === 1216);
        return f.farm && JSON.stringify({seed:f.farm.seed, grow:f.farm.grow, water:f.farm.water});
    });
    t.eq('離開地圖再回來：田的狀態還在', after, before);

    // 種植箱：放置、空的可以撿、有作物不能撿
    await t.give('planter', 1);
    const placed = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        const ent = {content:{id:'planter', count:1}, empty() {this.content = null;}};
        gs.enterPlaceMode(d.DB.item('planter'), ent);
        for(const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]])
        {
            const pt = {x:p.x + dx*32, y:p.y + dy*32};
            if(gs.isPlaceable(pt)) {gs.doPlace(pt); break;}
        }
        gs.exitPlaceMode?.();
        const b = d.objs().find(g => g.usage === 'planter');
        window.__plot = b;
        return b ? [b.objType, b.caps.join(), Object.keys(b._acts).filter(k => b._acts[k] === d.GM.EN).sort().join()] : null;
    });
    t.check('放下種植箱', !!placed, '');
    if (placed)
    {
        t.eq('種植箱：type＝usage planter、能力 farm＋pickable', `${placed[0]}|${placed[1]}`, 'planter|farm,pickable');
        t.eq('空的種植箱：可以撿、播種、觀察', placed[2], 'observe,pickup,sow');
        await t.give('seed_carrot', 1);
        t.eq('有作物：不能撿', await plot(t, async (d, o) => {await o.sow(d.GM.player, 'seed_carrot'); return o._acts[d.GM.PICKUP];}), 'hide');
        t.eq('作物圖在 cropY', await plot(t, (d, o) => o._coms.farm._crop?.y), -14);
        t.eq('種植箱只站左右施作（side lr）', await plot(t, (d, o) => {
            const g = o.posG, pts = o.getPts(d.GM.player);
            return `${o.side}|${pts.length > 0 && pts.every(q => q.y === g.y && Math.abs(q.x - g.x) === 32)}`;
        }), 'lr|true');
        await t.gotoMap('m_04x05/house-02');
        await t.gotoMap('m/m_04x05');
        const back = await t.eval(d => {
            const b = d.objs().find(g => g.usage === 'planter');
            window.__plot = b;
            return b ? `${b.farm?.seed}:${b._acts[d.GM.PICKUP]}:${b._coms.farm._cropKey}` : null;
        });
        t.eq('離開地圖再回來：種植箱＋作物都還在（runtime 存檔）', back, 'seed_carrot:hide:carrot-sprout');
        await plot(t, async (d, o) => {o.farmGrow(9); await o.reap(d.GM.player);});
        const p0 = await has(t, 'planter');
        await plot(t, async (d, o) => {await o.aEmit(d.GM.PICKUP, d.GM.player);});
        t.eq('收完變空：撿回包包', await has(t, 'planter'), p0 + 1);
    }

    // 左右都是牆的格子放不下種植箱；別的東西(不是只站左右)照放
    const corner = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, p = d.GM.player;
        const [px, py] = map.worldToTile(p.x, p.y);
        const tx = px + 2, ty = py, pt = map.tileToWorld(tx, ty);
        if(map.getWeightByTile(tx, ty) !== d.GM.W.EMPTY) {return 'skip';}
        const w = [tx - 1, tx + 1].map(x => map.getWeightByTile(x, ty));
        const put = (x, v) => map.setWeight(map.tileToWorld(x, ty), v);
        const can = (id) => {
            const ent = {content:{id, count:1}, empty() {}};
            gs.enterPlaceMode(d.DB.item(id), ent);
            const ok = gs.isPlaceable(pt);
            gs.exitPlaceMode();
            return ok;
        };
        const open = can('planter');
        put(tx - 1, 0); put(tx + 1, 0);
        const r = [open, can('planter'), map.hasSide(tx, ty)];
        put(tx - 1, w[0]); put(tx + 1, w[1]);
        return r.join();
    });
    t.eq('種植箱：左右有地方站可放、左右都是牆放不下', corner, 'true,false,false');

    t.check('karen 賣種子／肥料／種植箱', await t.eval(d => ['carrot', 'cabbage', 'potato', 'tomato', 'onion', 'corn', 'wheat', 'rice', 'pumpkin'].map(c => `seed_${c}`).concat('fertilizer', 'planter').every(id => d.DB.role('karen').inv.storage.items.some(i => (i.id ?? i) === id))));
    const bench = await t.eval(d => d.GM.player.recipesAt('bench').map(([id]) => id).join());
    t.check('工作台可以做種植箱', bench.includes('planter'), bench);
    const stove = await t.eval(d => d.GM.player.recipesAt('stove').map(([id]) => id).join());
    t.check('灶可以做烤馬鈴薯、番茄蔬菜湯', stove.includes('baked_potato') && stove.includes('veggie_soup'), stove);
});
