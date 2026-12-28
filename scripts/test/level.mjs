// 等級、五圍、經驗、配點、幸運、敵人數值（src/core/level.js、com_exp.js、com_stats.js）；node scripts/test/level.mjs
import {run} from './harness.mjs'

run('等級', async t => {
    await t.newGame();
    const J = JSON.stringify;

    // ---- 公式 ----
    const f = await t.eval(async () => {
        const L = await import('/src/core/level.js');
        let st = {level: 1, exp: 0}, need = 0;
        for (let lv = 1; lv < L.LEVEL_MAX; lv++) need += L.expNext(lv);
        const sums = [];
        for (let lv = 1; lv <= 10; lv++) sums.push(Object.values(L.allot(lv, {str: 7, dex: 3, con: 5, int: 1, luk: 2})).reduce((a, b) => a + b) === L.levelPts(lv));
        return {orc: L.allot(5, {str: 12, dex: 5, con: 8, int: 3, luk: 5}), none: L.innate({}), villager: L.innate({kind: 'npc'}),
                sums: sums.every(Boolean), need, two: L.addExp(st, 160), max: L.addExp(st, 99999), almost: L.addExp(st, 2249).level,
                luck: [L.luckRate(0.2, 5), L.luckRate(0.2, 15), L.luckRate(0.2, 0), L.luckRate(0.9, 20), L.luckRate(50, 10, 95)].map(v => Math.round(v * 1000) / 1000)};
    });
    t.eq('5 級獸人的五圍＝33 點照比例', J(f.orc), J({str: 12, dex: 5, con: 8, int: 3, luk: 5}));
    t.check('任何比例、1～10 級總和都剛好', f.sums);
    t.eq('沒寫等級＝1 級、各 5', J([f.none, f.villager]), J([{str: 5, dex: 5, con: 5, int: 5, luk: 5}, {str: 5, dex: 5, con: 5, int: 5, luk: 5}]));
    t.eq('升到 10 級共 2250 經驗', f.need, 2250);
    t.eq('160 經驗＝3 級剩 10；差 1 點還是 9 級；滿級不再累積', J([f.two, f.almost, f.max]), J([{level: 3, exp: 10}, 9, {level: 10, exp: 0}]));
    t.eq('幸運：5＝不變、15＝×1.3、0＝×0.85、上限 95%', J(f.luck), J([0.2, 0.26, 0.17, 0.95, 57.5]));

    // ---- 敵人數值：從五圍＋裝備算 ----
    const enemy = await t.eval(async d => {
        const ui = d.Ui.get(d.UI.TAG.DEBUGER);
        if (!ui._area) {ui.show('t'); ui.close();}
        const out = {}, p = d.GM.player, {computeDamage} = await import('/src/core/combat.js');
        for (let i = 0; i < 6; i++) p.equips[i] = null;
        ['sword-1', 'helmet-lea-1', 'armor-lea-1', 'boots-lea-1'].forEach((id, i) => {p.equips[i] = {id, count: 1};});
        p.setDirty();
        out.me = [p.total.atk, p.total.def, p.total.hpMax];
        const real = Math.random;
        for (const id of ['bandit-4', 'bandit-1', 'bandit-2', 'bandit-3', 'bandit-5', 'wolf', 'orc'])
        {
            await ui.process(`spawn ${id}`);
            const b = d.objs().find(g => g.id === id && g.uid === -1 && g.isAlive);
            b.think = async () => {};
            Math.random = () => 0.5;      // 不暴擊、不閃避、浮動＝×1
            out[id] = [b.total.atk, b.total.hpMax, -computeDamage(b, p).amount, -computeDamage(p, b).amount];
            Math.random = real;
            out[id].push(b.level ?? b.bb.meta.level);
            p.clearEffs(); b._remove();
        }
        return out;
    });
    t.eq('一階劍＋皮甲的玩家：攻 13.5、防 17、生命 50', J(enemy.me), '[13.5,17,50]');
    t.eq('每下打玩家／玩家每下打牠（不暴擊）', J(Object.entries(enemy).filter(([k]) => k !== 'me').map(([k, v]) => [k, v[2], v[3]])),
        J([['bandit-4', 6, 10], ['bandit-1', 7, 10], ['bandit-2', 5, 10], ['bandit-3', 7, 10], ['bandit-5', 6, 10], ['wolf', 5, 10], ['orc', 9, 8]]));
    t.eq('劍盜匪：攻 13.5、生命 40', J(enemy['bandit-4'].slice(0, 2)), '[13.5,40]');
    t.eq('弓盜匪吃敏捷：6×1.5＋6＝15', enemy['bandit-3'][0], 15);
    t.eq('法杖盜匪吃智慧：(5＋法杖 2)×1.5＋3＝13.5', enemy['bandit-5'][0], 13.5);
    t.eq('獸人：5 級、攻 18、生命 80', J([enemy.orc[4], enemy.orc[0], enemy.orc[1]]), '[5,18,80]');

    // ---- 經驗、升級、配點 ----
    const g = await t.eval(d => {
        const p = d.GM.player, out = {};
        for (let i = 0; i < 6; i++) p.equips[i] = null;
        p.setDirty(); p.heal({m: 1});
        out.start = [p.level, p.exp, p.freePts()];
        p.gainExp(60);
        out.up = [p.level, p.exp, p.freePts()];
        out.over = p.allotPts({str: 3});
        out.neg = p.allotPts({str: 3, dex: -1});
        p.total.states.hp = 30;
        out.ok = p.allotPts({con: 1, luk: 1});
        out.after = [p.total.con, p.total.luk, p.total.hpMax, p.total.states.hp, p.freePts(), p.total.def];
        p.gold = 99; out.poor = p.respec();
        p.gold = 150; out.respec = p.respec();
        out.back = [p.gold, p.total.hpMax, p.total.states.hp, p.freePts()];
        p.allotPts({con: 2});
        p.total.states.hp = 70;
        return out;
    });
    t.eq('開局 1 級、沒有點數', J(g.start), '[1,0,0]');
    t.eq('60 經驗：2 級剩 10、2 點', J(g.up), '[2,10,2]');
    t.eq('超過剩餘點數、負的＝不做', J([g.over, g.neg]), '[false,false]');
    t.eq('點體質：上限＋10、目前生命也＋10、防禦＋1；升級不補血', J([g.ok, g.after]), J([true, [6, 6, 60, 40, 0, 6]]));
    t.eq('重置：錢不夠不做；每點 50 金幣、生命退回去', J([g.poor, g.respec, g.back]), J([false, true, [50, 50, 30, 2]]));

    // ---- 存讀 ----
    const sv = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene');
        gs.save();
        return JSON.parse(JSON.stringify(d.Record.game.player.exp));
    });
    t.eq('存檔 {level, exp, alloc}', J([sv.level, sv.exp, sv.alloc.con]), '[2,10,2]');
    await t.eval(d => {
        const p = d.GM.player;
        p._removeForTest = true;
        d.Record.saveGame?.();
        d.game.scene.getScene('GameScene').restart();
    });
    await t.waitFor(d => d.GM.player && !d.GM.player._removeForTest && d.GM.player.isAlive, {what: '重新讀檔'});
    t.eq('讀檔：等級、配點、70 血都還在', J(await t.eval(d => {const p = d.GM.player; return [p.level, p.exp, p.total.con, p.total.hpMax, p.total.states.hp];})), '[2,10,7,70,70]');

    // ---- 打怪、劇情、委託給經驗 ----
    const k = await t.eval(async d => {
        const ui = d.Ui.get(d.UI.TAG.DEBUGER), p = d.GM.player, out = {};
        if (!ui._area) {ui.show('t'); ui.close();}
        const mk = async id => {await ui.process(`spawn ${id}`); const b = d.objs().find(o => o.id === id && o.uid === -1 && o.isAlive); b.think = async () => {}; return b;};
        const at = () => p.exp + (p.level === 3 ? 100 : 0);
        let e = at();
        (await mk('wolf')).takeDamage({amount: -999}, p);
        out.wolf = at() - e; e = at();
        (await mk('wolf')).takeDamage({amount: -999});
        out.nobody = at() - e; e = at();
        const b = await mk('bandit-4');
        b.total.states.hp = 1;
        const kills = [], G = d.Guild.onKill;
        d.Guild.onKill = (id, q, a) => kills.push(a === p);
        b.addEffs([{scope: 'target', stage: 'hit', type: 'dot', id: 'poison', a: -2, dur: 3}], 'target', 'hit', {by: p});
        out.saved = JSON.parse(JSON.stringify(b.actives[0])).by;
        await b.aEmit('turnstart');
        d.Guild.onKill = G;
        out.dot = [b.isAlive, kills, at() - e]; e = at();
        const {exec} = await import('/src/systems/script.js');
        exec(['exp+5']);
        out.script = at() - e;
        const {rewardText} = await import('/src/ui/reqtext.js');
        out.text = rewardText('orc_hunt').includes('經驗 150');
        return out;
    });
    t.eq('打死狼 +10；不是玩家打死的不給', J([k.wolf, k.nobody]), '[10,0]');
    t.eq('玩家的中毒毒死的：算玩家殺的（委託、經驗 +10），效果記 by', J([k.saved, k.dot]), J(['player', [false, [true], 10]]));
    t.eq('劇情指令 exp+5、委託報酬顯示經驗', J([k.script, k.text]), '[5,true]');

    // ---- 幸運影響中招；一招打多個目標，給自己的效果都留著 ----
    const l = await t.eval(d => {
        const p = d.GM.player, out = {}, real = Math.random;
        const eff = [{type: 'debuff', id: 'x', key: 'str', a: 0, chance: 0.2, dur: 2, scope: 'target', stage: 'hit'}];
        const hit = luk => {p.clearEffs(); Math.random = () => 0.22; p.addEffs(eff, 'target', 'hit', {by: {total: {luk}}}); Math.random = real; return p.actives.length;};
        out.luk = [hit(5), hit(15), hit(0)];
        p.clearEffs();
        const mine = id => [{type: 'buff', id, key: 'str', a: 1, dur: 2, scope: 'self', stage: 'hit'}];
        p.addEffs(mine('a'), 'self', 'hit', {by: p, dmg: 1}); p.addEffs(mine('b'), 'self', 'hit', {by: p, dmg: 1}); p.addEffs([], 'target', 'hit');
        p.emit('turnend');
        out.self = p.actives.map(e => e.id);
        p.clearEffs();
        return out;
    });
    t.eq('機率 20%、骰到 22%：幸運 5 沒中、15 中、0 沒中', J(l.luk), '[0,1,0]');
    t.eq('給自己的兩個增益都留著', J(l.self), '["a","b"]');

    // ---- 角色面板 ----
    const u = await t.eval(d => {
        const p = d.GM.player, f = d.Ui.get('profile'), out = {}, J2 = JSON.stringify;
        const vis = () => ['growth', 'ptCancel', 'ptOk', 'respec'].map(id => f.$(id).visible);
        p.gainExp(200);
        const free = p.freePts();
        f.show(p);
        const bar = () => f.$('exp').p;
        out.des = f.$('des').text;
        out.exp = [bar().bbc.text === `${p.exp} / ${p.expNext()}`, Math.abs(bar().bar.value - p.exp / p.expNext()) < 0.001];
        const wid = () => [f.width, f.$('stats').width, f.$('stats').getElement('items')[0].getElement('items')[1].x].map(Math.round);
        const plus = () => f.$('stats').getElement('items')[0].getElement('items')[2].visible;
        const w0 = wid(), {freePts, usedPts, expNext} = p;
        p.freePts = p.usedPts = () => 0; p.expNext = () => Infinity;
        f.refresh();
        out.none = [vis(), plus(), J2(wid()) === J2(w0), w0[1], bar().bbc.text, bar().bar.value];
        Object.assign(p, {freePts, usedPts, expNext});
        f.refresh();
        out.plus = plus();
        out.open = [vis(), f.$('stats').getElement('items')[0].getElement('items').length];
        f.onPlus('str'); f.onPlus('str'); f.onPlus('dex');
        out.pend = [vis(), p.total.str, f._left - (free - Math.min(3, free))];
        f.onPtCancel();
        out.cancel = [f._pending, p.total.str];
        f.onPlus('str');
        const s0 = p.total.str;
        f.onPtOk();
        out.ok = [p.total.str - s0, free - p.freePts()];
        f.onPlus('str');
        return out;
    });
    await new Promise(r => setTimeout(r, 300));
    if (process.env.SHOT) await t.page.screenshot({path: process.env.SHOT});
    t.check('面板顯示名字、等級', /Lv \d/.test(u.des), u.des);
    t.eq('經驗條：數字疊在條上、長度照比例', J(u.exp), '[true,true]');
    t.eq('沒點數沒配過：點數那排還在、＋ 藏起來但版面不動、五圍寬 130；滿級＝滿條 MAX', J(u.none), '[[true,false,false,false],false,true,130,"MAX",1]');
    t.eq('有點數：＋ 看得到', u.plus, true);
    t.eq('有點數：顯示整排＋重置、五圍旁有 ＋', J(u.open), '[[true,false,false,true],3]');
    t.eq('按 ＋ 還沒生效、出現 ❌ ✔️', J(u.pend), '[[true,true,true,false],5,0]');
    t.eq('❌ 清掉、✔️ 才生效', J([u.cancel, u.ok]), '[[0,5],[1,1]]');
    const tip = await t.eval(async d => {
        const f = d.Ui.get('profile'), I = d.Ui.get('info'), out = {};
        const wait = () => new Promise(r => setTimeout(r, d.GM.OVER_DELAY + 100));
        const text = () => I.visible ? I.getElement('items').map(o => o.text).join() : null;
        const row = f.$('stats').getElement('items')[0];
        row.emit('pointerover'); await wait();
        out.base = [text() === 'str'.des(), I.left >= row.right];
        row.emit('pointerout');
        out.out = I.visible;
        const miss = [], tab = name => {f._tabs.pickPage(name); return f._page._panel.getChildren().filter(o => o.input);};
        const all = {stats: [...d.GM.COMBAT, ...d.GM.RESIST], states: [d.GM.HP, ...d.GM.SURVIVAL]};
        for (const [name, keys] of Object.entries(all))
        {
            const rows = tab(name);
            if (rows.length !== keys.length) {miss.push(`${name}:${rows.length}`);}
            for (const [i, key] of keys.entries())
            {
                rows[i]?.emit('pointerover'); await wait();
                if (!key.des() || text() !== key.des()) {miss.push(key);}
                rows[i]?.emit('pointerout');
            }
        }
        out.miss = miss.join();
        f.$('stats').getElement('items')[1].emit('pointerover'); await wait();
        const was = I.visible;
        f.refresh();
        out.refresh = [was, I.visible];
        f.$('stats').getElement('items')[1].emit('pointerover');
        f.close(); await wait();
        out.close = I.visible;
        f.show(d.GM.player);
        f.$('stats').getElement('items')[1].emit('pointerover'); await wait();
        return out;
    });
    if (process.env.SHOT) {await t.page.screenshot({path: process.env.SHOT.replace('.png', '-tip.png')});}
    t.eq('滑到力量：右邊跳出說明、移開就收', J([tip.base, tip.out]), '[[true,true],false]');
    t.eq('兩個分頁每一列都有說明', tip.miss, '');
    t.eq('列重建、關面板：說明跟著收', J([tip.refresh, tip.close]), '[[true,false],false]');
    const obs = await t.eval(async d => {
        d.Ui.get('profile').close();
        const f = d.Ui.get('observe'), b = d.objs().find(o => o.bb?.meta?.kind === 'npc' && o.isAlive);
        f.show(b);
        const s = f._content.getElement('items')[0].text;
        f.close();
        return s;
    });
    t.check('觀察角色：名字旁有等級', /Lv 1/.test(obs), obs);
});
