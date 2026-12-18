// 除錯指令 ff（時間快轉）：參數解析、戰鬥擋下、持續動作取消、畫面上的作息 NPC 重擺、補算（公會布告、種田）、t 只剩查詢；node scripts/test/ff.mjs
import {run} from './harness.mjs'

const now = t => t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
const clock = t => t.eval(d => `${d.TimeSystem.time.h}:${d.TimeSystem.time.m}`);

// 每個有作息的 NPC：畫面上幾個實體、照抽象狀態該不該在這張圖、停留中（非工作／巡邏）離目的地多遠
const npcs = t => t.eval(async d => {
    const SM = (await import('/src/manager/schedule.js')).default;
    const gs = d.game.scene.getScene('GameScene');
    return Object.keys(SM.plans).map(id => {
        const st = d.Record.game.schedule[id];
        const ents = gs.roles.filter(r => r.id === id);
        const ent = ents[0];
        let far = null;
        if (ent && !st.dead && !st.path.length)
        {
            const com = ent._coms.schedule, sh = com._sh;
            if (!d.DB.work(sh?.do) && sh?.do !== 'patrol')
            {
                const p = com._go(st.node)?.getPts(ent)[0];
                if (p) far = Math.hypot(ent.x - p.x, ent.y - p.y);
            }
        }
        return {id, n: ents.length, inScene: !st.dead && SM._inScene(st), far, pos: ent ? `${ent.x},${ent.y}` : null};
    });
});

const npcCheck = (t, tag, list) => {
    t.check(`${tag}：沒有重複的實體`, list.every(r => r.n <= 1), list.filter(r => r.n > 1).map(r => r.id).join());
    const bad = list.filter(r => (r.n === 1) !== r.inScene);
    t.check(`${tag}：該在這張圖的才有實體`, !bad.length, bad.map(r => `${r.id}(${r.n}/${r.inScene})`).join());
    const stay = list.filter(r => r.far !== null);
    const off = stay.filter(r => r.far > 32);
    t.check(`${tag}：停留中的站在目的地（${stay.length} 個）`, !off.length, off.map(r => `${r.id}:${Math.round(r.far)}`).join());
};

run('ff', async t => {
    await t.newGame();

    // 參數
    t.eq('ff 30＝30 分', (await t.ff('30')).dt, 30);
    t.eq('ff 30m＝30 分', (await t.ff('30m')).dt, 30);
    t.eq('ff 2h＝120 分', (await t.ff('2h')).dt, 120);
    t.eq('ff 1d＝1440 分', (await t.ff('1d')).dt, 1440);
    t.eq('現在 11:00', await clock(t), '11:0');
    t.eq('ff 10:00＝明天 10:00（23 小時）', (await t.ff('10:00')).dt, 1380);
    t.eq('已經是 10:00 再 ff 10:00＝跳一整天', (await t.ff('10:00')).dt, 1440);
    t.eq('ff 10:30＝30 分', (await t.ff('10:30')).dt, 30);
    for (const a of ['0', 'abc', '25:00', '-3', ''])
    {
        const r = await t.ff(a);
        t.check(`ff ${a || '(空)'}：印用法、時間不動`, r.ok === false && r.dt === 0, JSON.stringify(r));
    }

    const form = await t.eval(d => {
        const g = d.Ui.get(d.UI.TAG.DEBUGER);
        g.show(); g._cmd = 'ff';
        g._vals.ff = {mode:'len'}; g.buildParams();
        const len = [Object.keys(g._inputs).join(), g._vals.ff.unit];
        g._vals.ff.mode = 'at'; g.buildParams();
        const at = Object.keys(g._inputs).join();
        g._cmd = 't'; g.buildParams();
        const tIn = Object.keys(g._inputs).length;
        g.close();
        return {len, at, tIn};
    });
    t.eq('表單：時長＝數量框＋單位（預設時）', form.len.join(), 'n,h');
    t.eq('表單：到時刻＝HH:MM 框', form.at, 'at');
    t.eq('表單：t 沒有欄位', form.tIn, 0);

    // t 只剩查詢
    const t0 = await now(t);
    await t.eval(d => d.Ui.get(d.UI.TAG.DEBUGER).process('t h:5 m:0'));
    t.eq('t h:5 不會改時間', await now(t), t0);
    t.check('t 印出時間', await t.eval(d => /D\d+ 10:30/.test(d.Ui.get(d.UI.TAG.DEBUGER)._area.text)));

    // 戰鬥中擋下
    const combat = await t.eval(async d => {
        const {GS} = await import('/src/core/setting.js');
        const m0 = GS.mode;
        GS.mode = d.GM.MODE.COMBAT;
        const t0 = d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
        const ok = await d.Ui.get(d.UI.TAG.DEBUGER).process('ff 1h');
        const dt = d.TimeSystem.toTotalMinutes(d.TimeSystem.time) - t0;
        GS.mode = m0;
        return {ok, dt, msg: d.Ui.get(d.UI.TAG.DEBUGER)._area.text.includes('戰鬥中不能快轉')};
    });
    t.check('戰鬥中：擋下、時間不動、印原因', combat.ok === false && combat.dt === 0 && combat.msg, JSON.stringify(combat));

    // 持續動作取消
    await t.eval(d => d.GM.player.idleFor(600));
    await t.waitFor(d => d.GM.player.isBusy, {what:'wait 開始'});
    const busy = await t.ff('1h');
    const after = await t.eval(d => [d.GM.player.isBusy, d.GM.player.bb.sta === d.GM.ST.BUSY]);
    t.check('wait 中 ff 1h：照跳', busy.ok === true && busy.dt >= 60 && busy.dt < 70, JSON.stringify(busy));
    t.eq('wait 被取消', after.join(), 'false,false');

    // 作息 NPC
    await t.ff('03:00');
    const night = await npcs(t);
    npcCheck(t, '03:00', night);
    await t.ff('12:00');
    const noon = await npcs(t);
    npcCheck(t, '12:00', noon);
    const moved = noon.filter(r => night.find(o => o.id === r.id)?.pos !== r.pos);
    t.check('03:00→12:00：有 NPC 換位置／進出這張圖', moved.length > 0, '');
    t.check('有在畫面上停留的 NPC 可以比對', noon.some(r => r.far !== null) || night.some(r => r.far !== null), '');

    // 補算：公會 6:00 換布告
    const g = await t.eval(d => d.Guild.state.day);
    await t.ff('06:00');
    t.eq('跨過 6:00：公會換布告（state.day＝今天）', await t.eval(d => d.Guild.state.day), await t.eval(d => d.TimeSystem.time.d));
    t.check('布告日比快轉前新', (await t.eval(d => d.Guild.state.day)) > g, '');

    // 補算：種田
    const grow = await t.eval(async d => {
        const scene = d.game.scene.getScene('GameScene');
        const cls = d.objs().find(o => o.isFixture).constructor.of('plot');
        const p = d.GM.player;
        window.__plot = new cls(scene, p.x + 32, p.y).init_runtime({id:'pot'});
        p.reward([{type:'item', id:'seed_carrot', count:1}, {type:'item', id:'watering-can', count:1}]);
        return await window.__plot.sow(p, 'seed_carrot') && await window.__plot.water(p);
    });
    t.check('播種＋澆水', grow, '');
    await t.ff('1d');
    t.eq('ff 1d：作物長 1 天', await t.eval(() => window.__plot.farm.grow), 1);
});
