// 持續動作（com_busy.js）：BUSY 時回合自動跑、做完回 IDLE、點畫面／受傷中斷；node scripts/test/busy.mjs
import {run} from './harness.mjs'

const now = d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time);

run('持續動作', async t => {
    await t.newGame();

    const t0 = await t.eval(now);
    await t.eval(d => d.GM.player.idleFor(10));
    t.eq('開始後狀態是 busy', await t.eval(d => d.GM.player.sta), 'busy');
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'等 10 分鐘結束'});
    const dt = (await t.eval(now)) - t0;
    t.check('等 10 分鐘：時間自己往前走了約 10 分鐘', dt >= 10 && dt <= 12, `走了 ${dt}`);
    t.eq('結束後 isBusy=false', await t.eval(d => d.GM.player.isBusy), false);

    const t1 = await t.eval(now);
    await t.eval(d => d.GM.player.idleFor(600, 50));
    await new Promise(r => setTimeout(r, 600));
    await t.eval(d => d.GM.player.busyClick({x:0, y:0}));
    t.eq('點畫面＝取消，回到 idle', await t.eval(d => d.GM.player.sta), 'idle');
    await new Promise(r => setTimeout(r, 300));
    const t2 = await t.eval(now);
    t.check('取消後時間停住（沒有跑滿 600 分鐘）', t2 - t1 > 0 && t2 - t1 < 100, `走了 ${t2 - t1}`);
    await new Promise(r => setTimeout(r, 300));
    t.eq('取消後不再自己走', await t.eval(now), t2);

    await t.eval(d => d.GM.player.idleFor(600, 50));
    await new Promise(r => setTimeout(r, 300));
    await t.eval(d => d.GM.player.takeDamage({amount:-1}));
    t.eq('受傷＝中斷', await t.eval(d => d.GM.player.sta), 'idle');

    await t.eval(d => d.GM.player.idleFor(600, 50));
    await t.eval(d => d.game.scene.getScene('GameScene').save());
    t.eq('存檔前先收手', await t.eval(d => d.GM.player.sta), 'idle');
});
