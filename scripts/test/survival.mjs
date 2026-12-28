// 飢渴與回血（docs/combat-architecture.md §2b）：自然回血、70%／100% 提醒、餓死渴死、食物不回血、治療藥水、戰鬥中用道具花一回合、睡覺；node scripts/test/survival.mjs
import {run} from './harness.mjs'

run('飢渴與回血', async t => {
    await t.newGame();
    const J = JSON.stringify;
    // 跳過 n 回合，等整輪跑完
    const turn = (n = 1) => t.eval(async (d, n) => {
        const p = d.GM.player, wait = async ok => {for (let i = 0; i < 1000 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); if (!ok()) throw new Error('回合沒有跑完');};
        for (let i = 0; i < n; i++)
        {
            await wait(() => p._resolve);
            const t0 = d.TimeSystem.ticks;
            p.next();
            await wait(() => d.TimeSystem.ticks !== t0 && p._resolve);
        }
    }, n);
    const set = (hp, hunger, thirst, mode = 'NORMAL') => t.eval((d, hp, hunger, thirst, mode) => {
        Object.assign(d.GM.player.total.states, {hp, hunger, thirst});
        d.GM.player.coms.stats._regen = 0;
        d.GS.mode = d.GM.MODE[mode];
        d.Battle._calm = -99;       // 沒有敵人也先不要結束戰鬥
        window.__msgs ??= (d.game.scene.getScene('GameScene').events.on('msg', m => window.__msgs.push(m)), []);
        window.__msgs.length = 0;
    }, hp, hunger, thirst, mode);
    const hp = () => t.eval(d => d.GM.player.total.states.hp);
    const msgs = () => t.eval(() => window.__msgs.slice());

    // ---- 自然回血 ----
    await set(20, 0, 0);
    await turn(4);
    t.eq('4 回合：還沒回', await hp(), 20);
    await turn(1);
    t.eq('5 回合 +1', await hp(), 21);
    await turn(5);
    t.eq('10 回合 +2', await hp(), 22);
    await set(50, 0, 0);
    await turn(6);
    t.eq('滿血不超過上限', await hp(), 50);
    await set(20, 75, 0);
    await turn(6);
    t.eq('餓（75%）不回血', await hp(), 20);
    await set(20, 0, 75);
    await turn(6);
    t.eq('渴（75%）不回血', await hp(), 20);
    await set(20, 0, 0, 'COMBAT');
    await turn(6);
    t.eq('戰鬥中不回血', await hp(), 20);

    // ---- 提醒、扣血 ----
    await set(30, 69.97, 0);
    await turn(3);
    const warn = await msgs();
    t.eq('到 70%：提醒一次', J(warn.filter(m => m.includes('肚子餓了'))), J(['肚子餓了，不吃東西就不會自然回血']));
    await set(30, 0, 99.9);
    await turn(2);
    t.eq('渴到 100%：提醒一次、每回合扣 1', J([(await msgs()).filter(m => m.includes('渴到受不了')).length, await hp()]), J([1, 28]));
    await set(30, 100, 100);
    await turn(3);
    t.eq('兩個都滿：每回合扣 2', await hp(), 24);

    // 餓著也能把持續動作做完；剛到 100% 那一下會中斷
    const busy = await t.eval(async d => {
        const p = d.GM.player;
        let n = 0, why;
        p.busy({speed: 1, step: () => ++n >= 4 ? 'done' : 'go', stop: w => {why = w;}});
        for (let i = 0; i < 500 && !why; i++) await new Promise(r => setTimeout(r, 10));
        return [n, why];
    });
    t.eq('餓著時持續動作不會每回合被打斷', J(busy), J([4, 'done']));
    await set(30, 0, 99);
    const cut = await t.eval(async d => {
        let why;
        d.GM.player.busy({speed: 1, step: () => 'go', stop: w => {why = w;}});
        for (let i = 0; i < 500 && !why; i++) await new Promise(r => setTimeout(r, 10));
        return why;
    });
    t.eq('剛到 100%：中斷持續動作', cut, 'hurt');

    // ---- 食物、藥水 ----
    // 用背包裡的 id，回傳用完後的狀態
    const use = id => t.eval((d, id) => {
        const p = d.GM.player, items = p.storage.items, i = items.findIndex(x => x?.id === id);
        const ent = {id, content: items[i], dat: d.DB.item(id), empty: () => {items[i] = null;}};
        const s = p.total.states, ticks = d.TimeSystem.ticks;
        p.use(ent);
        return {hp: s.hp, hunger: Math.round(s.hunger), left: items[i]?.count ?? 0, ticks};
    }, id);
    const ticks = () => t.eval(d => d.TimeSystem.ticks);
    await t.give('cooked_meat', 1);
    await t.give('small_heal_potion', 5);
    await set(20, 90, 0);
    const meat = await use('cooked_meat');
    t.check('熟肉：不回血、解飢餓', meat.hp === 20 && meat.hunger < 90, J(meat));
    await set(20, 90, 90);
    const pot = await use('small_heal_potion');
    t.eq('小治療藥水：+20、又餓又渴也有效、少一瓶', J([pot.hp, pot.left]), J([40, 4]));
    await new Promise(r => setTimeout(r, 300));
    t.eq('平常用道具不花回合', await ticks(), pot.ticks);
    await set(45, 0, 0);
    t.eq('不會超過上限', (await use('small_heal_potion')).hp, 50);
    await set(20, 0, 0, 'COMBAT');
    const fight = await use('small_heal_potion');
    await t.waitFor((d, t0) => d.TimeSystem.ticks > t0 && d.GM.player._resolve, {what: '戰鬥中喝藥水過一回合'}, fight.ticks);
    t.eq('戰鬥中喝藥水：剛好花一回合', J([fight.hp, await ticks() - fight.ticks]), J([40, 1]));
    const denied = await t.eval(d => {
        const p = d.GM.player, r = p._resolve;
        p._resolve = null;
        const content = {id: 'small_heal_potion', count: 1};
        p.use({id: 'small_heal_potion', content, dat: d.DB.item('small_heal_potion'), empty() {}});
        p._resolve = r;
        return content.count;
    });
    t.eq('戰鬥中還沒輪到自己：不能用', denied, 1);
    t.check('馬克宏有賣小治療藥水', await t.eval(d => JSON.stringify(d.DB.role('macron').inv.storage.items).includes('small_heal_potion')));

    // ---- 睡覺 ----
    await set(20, 0, 0);
    const nap = await t.eval(d => {
        const p = d.GM.player, s = p.total.states;
        for (let i = 0; i < 6; i++) p.passTime(10);
        const a = s.hp;
        Object.assign(s, {hp: 20, hunger: 0, thirst: 69});
        for (let i = 0; i < 6; i++) p.passTime(10);
        return [a, s.hp];
    });
    t.eq('睡 1 小時 +12；睡到一半渴過 70% 就停（16 分鐘 +3）', J(nap), J([32, 23]));
    await t.gotoMap('m_04x05/musk-home');
    await t.ff('10:00');
    await set(20, 0, 98);
    const sleep = await t.eval(async d => {
        const bed = d.objs().find(o => o.usage === 'bed'), now = () => d.TimeSystem.toTotalMinutes(d.TimeSystem.time), t0 = now(), s = d.GM.player.total.states;
        await d.Sleep.start(bed, t0 + 300);
        const dt = now() - t0, hp = s.hp;
        await d.Sleep.start(bed, now() + 60);
        return {dt, hp, sta: d.GM.player.sta, again: now() - t0 - dt};
    });
    t.eq('渴到 100% 自動醒來、睡夢中不扣血、再睡會被擋', J(sleep), J({dt: 40, hp: 20, sta: 'idle', again: 0}));

    // ---- 真的會死 ----
    await set(2, 100, 0);
    await turn(1);
    t.eq('剩 1 血還活著', await hp(), 1);
    await t.eval(d => d.GM.player.next());
    await t.waitFor(d => d.Ui.get(d.UI.TAG.GAMEOVER)?.isOpen, {what: '餓死 → GameOver'});
    t.check('餓死：打輸畫面', await t.eval(d => !d.GM.player.isAlive));
});
