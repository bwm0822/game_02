// 種菜（com_farm.js、usage plot、item.json grow）：播種、澆水（水壺）、照種植時間每 24h 一輪、補算、施肥、收成、觀察狀態、存讀；node scripts/test/farm.mjs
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
    t.eq('播種', await plot(t, (d, o) => o.sow(d.GM.player, 'seed_carrot')), true);
    t.eq('種子 -1', await has(t, 'seed_carrot'), 1);
    t.eq('狀態 grow 0、還沒澆', await plot(t, (d, o) => `${o.farm.seed}:${o.farm.grow}:${o.farm.wet}`), 'seed_carrot:0:false');
    t.eq('有東西了不能再播', await plot(t, (d, o) => o.sow(d.GM.player, 'seed_carrot')), false);
    t.eq('觀察：長大中、需要澆水、可以施肥', await plot(t, (d, o) => o.farmStatus().join('|')), '蘿蔔：生長 0／3 天|需要澆水|可以施肥');

    t.eq('沒水壺澆不了', await plot(t, (d, o) => o.water(d.GM.player)), false);
    await t.give('bottle', 1);
    t.eq('有水壺（新的＝dft 3 格）就能澆', await plot(t, (d, o) => o.water(d.GM.player)), true);
    t.eq('水壺 3→2', await t.eval(d => d.GM.player.queryItem(i => i.id === 'bottle')[0].capacity), 2);
    t.eq('土濕了', await plot(t, (d, o) => o.farm.wet), true);
    t.eq('同一輪再澆＝不扣水', await plot(t, (d, o) => o.water(d.GM.player)), false);
    t.eq('水壺還是 2', await t.eval(d => d.GM.player.queryItem(i => i.id === 'bottle')[0].capacity), 2);
    t.eq('觀察：已澆水、還有 24 小時', await plot(t, (d, o) => o.farmStatus()[1]), '已澆水（還有 24 小時長大）');

    await inc(t, 1439);
    t.eq('種下後 23:59：還是第 0 輪、沒長', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}`), '0:0');
    await inc(t, 1);
    t.eq('滿 24 小時：長 1 天、土乾了', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}:${o.farm.wet}`), '1:1:false');
    await inc(t, 1440);
    t.eq('這輪沒澆：不長', await plot(t, (d, o) => `${o.farm.round}:${o.farm.grow}`), '2:1');

    t.eq('施肥：沒肥料', await plot(t, (d, o) => o.fert(d.GM.player)), false);
    await t.give('fertilizer', 2);
    t.eq('施肥', await plot(t, (d, o) => o.fert(d.GM.player)), true);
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
    t.eq('收成', await plot(t, (d, o) => o.reap(d.GM.player)), true);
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
});
