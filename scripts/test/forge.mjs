// 馬斯克打鐵：作息 do:"forge" → 找附近 kind:"forge" 的 prefab、op('use')、拿 blacksmith-hammer 即時揮 smith；說話暫停、出發時放下＋關爐；node scripts/test/forge.mjs
import {run} from './harness.mjs'

const MAP = 'm/m_04x05';

run('forge', async t => {
    await t.newGame();
    await t.eval(d => {Object.assign(d.TimeSystem.time, {h:10, m:0}); delete d.Record.game.schedule?.musk;});
    await t.gotoMap(MAP);

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const info = () => t.eval(d => {
        const musk = d.objs().find(o => o.id === 'musk'), forge = d.objs().find(o => o.kind === 'forge');
        const sch = musk?.coms.schedule;
        return {musk: !!musk, look: forge?.getLook(), hold: musk?.view._holdId ?? null, working: sch?._work?.target?.obj === forge, at: !!musk && !!forge && musk.isAt(forge)};
    });
    // 計 anim_play('smith') 的次數
    await t.eval(d => {
        const musk = d.objs().find(o => o.id === 'musk');
        const play = musk.anim_play;
        window.__swings = 0;
        musk.anim_play = (id, ...a) => {if (id === 'smith') window.__swings++; return play(id, ...a);};
    });
    const swings = () => t.eval(() => window.__swings);

    const a = await info();
    t.check('進地圖時馬斯克在上班：站爐邊、爐開、拿 blacksmith-hammer', a.musk && a.at && a.look === 'on' && a.hold === 'blacksmith-hammer' && a.working, JSON.stringify(a));
    await sleep(2700);
    const n1 = await swings();
    t.check('玩家不動也會即時揮槌（2.7 秒 ≥ 2 下）', n1 >= 2, `${n1} 下`);

    // 說話時暫停
    await t.eval(d => d.objs().find(o => o.id === 'musk').talk());
    const n2 = await swings();
    await sleep(2500);
    t.eq('對話中不揮槌', await swings(), n2);
    await t.eval(d => d.Ui.get(d.UI.TAG.DIALOG).close());
    await sleep(1500);
    t.check('對話關掉接著敲', await swings() > n2);

    // 被別的行為帶走（清掉 bb.go）：停手、放下、爐不關；回作息直接走回爐邊重開
    const b = await t.eval(async d => {
        const musk = d.objs().find(o => o.id === 'musk'), forge = d.objs().find(o => o.kind === 'forge');
        const gs = d.game.scene.getScene('GameScene');
        const p = gs.named['musk-p1'];
        musk.updatePos(p.getPts(musk)[0]);
        musk.bb.go = null;
        await new Promise(r => setTimeout(r, 1500));
        const out = {hold: musk.view._holdId ?? null, look: forge.getLook(), working: !!musk.coms.schedule._work};
        for (let i = 0; i < 20 && !musk.coms.schedule._work; i++) {await musk.updateSch();}
        out.back = [musk.isAt(forge), musk.bb.go?.obj === forge, musk.coms.schedule._work?.target?.obj === forge, musk.view._holdId ?? null];
        return out;
    });
    t.eq('打斷：停手放下槌、爐還開著', JSON.stringify([b.hold, b.look, b.working]), '[null,"on",false]');
    t.eq('回作息：走回爐邊、重新拿槌開工', JSON.stringify(b.back), '[true,true,true,"blacksmith-hammer"]');

    // 出發（12:10 抵達旅店）：放下槌、關爐
    const c = await t.eval(async d => {
        const SM = (await import('/src/manager/schedule.js')).default;
        const musk = d.objs().find(o => o.id === 'musk'), forge = d.objs().find(o => o.kind === 'forge');
        Object.assign(d.TimeSystem.time, {h:12, m:5});
        SM.update();
        const path = d.Record.game.schedule.musk.path.length;
        await musk.updateSch();
        return {path, hold: musk.view._holdId ?? null, look: forge.getLook(), working: !!musk.coms.schedule._work};
    });
    t.check('（前提）12:05 已經出發', c.path > 0, JSON.stringify(c));
    t.eq('出發：放下槌、關爐、不再工作', JSON.stringify([c.hold, c.look, c.working]), '[null,"off",false]');

    // 下午不在：進地圖爐是關的
    await t.eval(d => {Object.assign(d.TimeSystem.time, {h:18, m:0}); delete d.Record.game.schedule.musk;});
    await t.gotoMap('m_04x05/house-01');
    await t.gotoMap(MAP);
    const e = await info();
    t.eq('18:00 馬斯克在旅店：爐關著', JSON.stringify([e.musk, e.look]), '[false,"off"]');
});
