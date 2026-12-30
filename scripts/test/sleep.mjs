// 睡覺（docs/sleep.md）：時間規則、面板（色帶拖曳、預設、上限）、快轉、飢餓口渴、狀態／冷卻、敵人擋、提早醒、床主趕人、訂房、存檔；node scripts/test/sleep.mjs
// SHOT=1＝把面板跟睡著的畫面存到 scripts/test/out/
import {run} from './harness.mjs'
import {wakeTimes, defaultWake, checkoutAt} from '../../src/data/sleepplan.js'

const D = 1440, at = (d, h, m = 0) => d * D + h * 60 + m;
const J = JSON.stringify;
const F1 = 'm_00_00/trump-inn-f1', F2 = 'm_00_00/trump-inn-f2', MUSK = 'm_00_00/musk-home';

// 直接睡（不開面板）：對著床 bed 睡到 min 分鐘後，等醒來；回傳過了幾分鐘
const sleepFor = (t, min, name) => t.eval(async (d, min, name) => {
    const bed = d.objs().find(o => o.usage === 'bed' && (name === null ? !o.bb.name : o.bb.name === name));
    const now = () => d.TimeSystem.toTotalMinutes(d.TimeSystem.time), t0 = now();
    await d.Sleep.start(bed, t0 + min);
    return now() - t0;
}, min, name);

run('sleep', async t => {
    // ── 純函式 ──
    const now = at(3, 21, 37), ts = wakeTimes(now);
    t.eq('起床時刻：第一格 22:00、最後一格剛好 24 小時後', J([ts[0], ts[1], ts.at(-1)]), J([at(3, 22), at(3, 22, 30), now + D]));
    t.check('中間都對齊半小時', ts.slice(0, -1).every(x => x % 30 === 0), '');
    t.eq('離整點不到 10 分鐘的那格不列', wakeTimes(at(0, 21, 55))[0], at(0, 22, 30));
    t.eq('有上限（退房）：最後一格＝上限', wakeTimes(now, at(4, 12)).at(-1), at(4, 12));
    t.eq('預設：21:37→隔天 6:00、02:00→當天 6:00、10:10→約 1 小時後', J([defaultWake(now, ts), defaultWake(at(3, 2), wakeTimes(at(3, 2))), defaultWake(at(3, 10, 10), wakeTimes(at(3, 10, 10)))]),
        J([at(4, 6), at(3, 6), at(3, 11)]));
    t.eq('退房：13:00→隔天 12:00、06:00→隔天、05:59→當天 12:00', J([checkoutAt(at(2, 13)), checkoutAt(at(2, 6)), checkoutAt(at(2, 5, 59))]), J([at(3, 12), at(3, 12), at(2, 12)]));

    // ── 面板 ──
    await t.newGame();
    await t.gotoMap(MUSK);
    await t.ff('10:00');
    const ui = await t.eval(d => {
        const bed = d.objs().find(o => o.usage === 'bed'), p = d.GM.player, u = d.Ui.get('sleep');
        bed.emit('rest', p);
        const out = {open: u.isOpen, sta: p.sta, dur: u.value - d.TimeSystem.toTotalMinutes(d.TimeSystem.time), info: u.$('info').text};
        const m = u._bar.getWorldTransformMatrix();
        out.box = {x: m.tx, y: m.ty, w: u._bar.width, h: u._bar.height};
        return out;
    });
    t.eq('休息＝開面板、還沒躺下、白天預設 1 小時', J([ui.open, ui.sta, ui.dur]), J([true, 'idle', 60]));
    t.check('面板文字：時數＋起床時刻', ui.info.includes('1 小時') && ui.info.includes('今天 11:00'), ui.info);
    // 真的用滑鼠拖
    const X = h => ui.box.x - ui.box.w / 2 + ui.box.w * h / 24, Y = ui.box.y + ui.box.h / 2 - 13;
    const val = () => t.eval(d => d.Ui.get('sleep').value - d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
    const tick = () => new Promise(r => setTimeout(r, 120));
    await t.page.mouse.move(X(1), Y); await tick(); await t.page.mouse.down(); await tick();
    await t.page.mouse.move(X(5), Y, {steps: 4}); await tick();
    await t.page.mouse.move(X(8), Y, {steps: 4}); await tick(); await t.page.mouse.up(); await tick();
    t.eq('拖把手到 8 小時', await val(), 480);
    await t.page.mouse.click(X(24) - 1, Y); await tick();
    t.eq('點最右邊＝24 小時', await val(), D);
    if (process.env.SHOT) await t.page.screenshot({path: 'scripts/test/out/sleep-panel.png'});
    await t.eval(d => d.Ui.get('sleep').cancel());
    t.eq('取消：關面板、沒睡', J(await t.eval(d => [d.Ui.get('sleep').isOpen, d.GM.player.sta])), J([false, 'idle']));

    // ── 睡 2 小時 ──
    const a = await t.eval(async d => {
        const p = d.GM.player, s = p.total.states, bed = d.objs().find(o => o.usage === 'bed');
        s.hunger = 0; s.thirst = 0; s.hp = 20;
        const ab = p.abilities; ab.__t = {remain: 30}; ab.__u = {remain: 200};
        p.actives.push({id: 'x1', type: 'dot', a: -2, remaining: 5}, {id: 'x2', type: 'buff', key: 'atk', a: 1, remaining: 500}, {id: 'x3', type: 'buff', key: 'atk', a: 1, remaining: 60});
        const t0 = d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
        d.Ui.get('sleep').show(bed);
        d.Ui.get('sleep')._set(t0 + 120);
        d.Ui.get('sleep').confirm();
        await new Promise(r => setTimeout(r, 700));
        const mid = [p.sta, d.Ui.get('sleeping').isOpen, p.parentContainer === bed.view._shape];
        return {t0, mid};
    });
    t.eq('按睡覺：躺進床裡、畫面變暗', J(a.mid), J(['sleep', true, true]));
    if (process.env.SHOT) await t.page.screenshot({path: 'scripts/test/out/sleep-dark.png'});
    await t.waitFor(d => !d.Sleep.busy && !d.Ui.get('sleeping').isOpen, {what: '睡醒'});
    const b = await t.eval((d, t0) => {
        const p = d.GM.player, s = p.total.states, ab = p.abilities;
        const out = {dt: d.TimeSystem.toTotalMinutes(d.TimeSystem.time) - t0, sta: p.sta, free: p.parentContainer === null, hunger: +s.hunger.toFixed(3), thirst: +s.thirst.toFixed(3), hp: s.hp,
            cd: [ab.__t.remain, ab.__u.remain], eff: p.actives.map(e => `${e.id}:${e.remaining}`).join()};
        delete ab.__t; delete ab.__u; p.actives.length = 0;
        const g = JSON.parse(localStorage.getItem('game') ?? 'null');
        out.saved = g && g.time.h === d.TimeSystem.time.h && Math.hypot(g.pos.x - p.x, g.pos.y - p.y) < 1;
        return out;
    }, a.t0);
    t.eq('睡 2 小時＝剛好 120 分、自動下床', J([b.dt, b.sta, b.free]), J([120, 'idle', true]));
    t.eq('飢餓口渴＝醒著的 1/4；中毒扣掉剩下 5 回合（10）、每 5 分鐘回 1（24）', J([b.hunger, b.thirst, b.hp]), J([1.5, 7.5, 34]));
    t.eq('冷卻、增益照分鐘扣', J([b.cd, b.eff]), J([[0, 80], 'x2:380']));
    t.check('醒來自動存檔（時間、床邊的位置）', b.saved, '');

    const dot = await t.eval(d => {
        const p = d.GM.player, s = p.total.states;
        s.hp = 3; s.hunger = 80; p.actives.push({id: 'x', type: 'dot', a: -2, remaining: 50});
        p.passTime(10); p.passTime(10);
        const hp = s.hp; p.actives.length = 0; s.hp = p.total.hpMax; s.hunger = 0;
        return hp;
    });
    t.eq('中毒睡覺至少留 1 點生命', dot, 1);

    // ── 擋、提早醒 ──
    const block = await t.eval(async d => {
        const {GS} = await import('/src/core/setting.js');
        const bed = d.objs().find(o => o.usage === 'bed'), m0 = GS.mode;
        GS.mode = d.GM.MODE.COMBAT;
        bed.emit('rest', d.GM.player);
        const open = d.Ui.get('sleep').isOpen;
        GS.mode = m0;
        return open;
    });
    t.eq('戰鬥中不能睡', block, false);
    const early = async wake => {
        await t.eval(d => {
            window.__t0 = d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
            d.Sleep.start(d.objs().find(o => o.usage === 'bed'), window.__t0 + 420);
        });
        await t.waitFor(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time) > window.__t0, {what: '快轉開始'});
        await wake();
        await t.waitFor(d => !d.Sleep.busy && !d.Ui.get('sleeping').isOpen, {what: '提早醒'});
        return t.eval(d => [d.TimeSystem.toTotalMinutes(d.TimeSystem.time) - window.__t0, d.GM.player.sta]);
    };
    const e1 = await early(() => t.page.mouse.click(300, 300));
    t.check('點畫面提早醒：時間停在當下', e1[0] > 0 && e1[0] < 420 && e1[1] === 'idle', J(e1));
    await t.ff('08:30');
    const e2 = await early(() => t.page.keyboard.press('Escape'));
    t.check('Esc 提早醒', e2[0] > 0 && e2[0] < 420 && e2[1] === 'idle', J(e2));

    // ── 床主趕人 ──
    await t.ff('18:00');
    const caught = async () => {
        const f0 = await t.q('musk.favor');
        const dt = await sleepFor(t, D, 'bed');
        return t.eval((d, dt, f0) => {
            const o = d.objs().filter(x => x.id === 'musk'), p = d.GM.player;
            return {dt, clock: d.TimeSystem.time.h * 60 + d.TimeSystem.time.m, n: o.length, owner: o[0]?.sta, inBed: !!o[0]?.parentContainer, me: p.sta, fav: +(d.Quality.get('musk.favor') - f0).toFixed(2),
                user: d.objs().find(x => x.usage === 'bed').coms.bed._user?.id};
        }, dt, f0);
    };
    const c = await caught();
    t.check('睡馬斯克的床：約 20:30 被叫醒', c.clock >= 1220 && c.clock <= 1250 && c.dt < D, J(c));
    t.eq('床主躺上床、玩家在床邊、扣 5 好感', J([c.n, c.owner, c.inBed, c.me, c.fav, c.user]), J([1, 'sleep', true, 'idle', -5, 'musk']));
    const gone = await t.eval(d => {const bed = d.objs().find(x => x.usage === 'bed'); return bed.acts.rest !== undefined && !!bed.view._zone.input?.enabled;});
    t.eq('有人睡的床點不到', gone, false);
    await t.ff('10:00');
    t.eq('床主出門：床空出來、又點得到', J(await t.eval(d => {const bed = d.objs().find(x => x.usage === 'bed'); return [bed.coms.bed._user, !!bed.view._zone.input?.enabled, d.objs().some(x => x.id === 'musk')];})), J([null, true, false]));

    // ── 旅館訂房 ──
    const RENT = '訂房（10 金幣）', ROOM = '我的房間用到什麼時候？';
    await t.gotoMap(F2);
    const act = () => t.eval(d => d.objs().find(o => o.usage === 'bed' && o.bb.rent).act ?? null);
    const rest = () => t.eval(d => d.objs().find(o => o.usage === 'bed' && o.bb.rent).acts.rest === d.GM.EN);
    t.eq('沒訂房：客床的休息不能用', await rest(), false);
    t.eq('沒訂房：硬睡也不行', await sleepFor(t, 60, null), 0);
    await t.gotoMap(F1);
    await t.eval(d => d.GM.player.reward([{type: 'gold', count: 10 - d.GM.player.gold}]));
    await t.eval(d => d.GM.player.reward([{type: 'gold', count: -5}]));
    const opts = () => t.eval(d => {
        d.objs().find(g => g.id === 'trump').talk();
        const dlg = d.Ui.get('dialog'), B = dlg.dialog.B.map(b => `${b.text}${b.enabled === false ? '(灰)' : ''}`);
        dlg.close();
        return B;
    });
    t.check('錢不夠：訂房反灰', (await opts()).includes(`${RENT}(灰)`), '');
    await t.eval(d => d.GM.player.reward([{type: 'gold', count: 5}]));
    await t.talk('trump', RENT);
    const r = await t.eval(d => ({gold: d.GM.player.gold, q: d.Quality.get('inn.trump'), until: d.Inn.until('inn.trump') - d.TimeSystem.time.d * 1440}));
    t.eq('跟川普訂房：扣 10 金、用到隔天 12:00', J(r), J({gold: 0, q: 1, until: 1440 + 720}));
    const o2 = await opts();
    t.check('訂了：換成問退房時間', o2.includes(ROOM) && !o2.some(x => x.startsWith('訂房')), J(o2));
    await t.gotoMap(F2);
    t.eq('訂了房：客床能睡', J([await rest(), await act()]), J([true, 'rest']));
    const lim = await t.eval(d => {
        const u = d.Ui.get('sleep');
        u.show(d.objs().find(o => o.usage === 'bed' && o.bb.rent));
        u._set(Infinity); u._set(1e9);
        const out = [u.value === d.Inn.until('inn.trump') || u.value - d.TimeSystem.toTotalMinutes(d.TimeSystem.time) === 1440, u.$('note').text.includes('12:00')];
        u.cancel();
        return out;
    });
    t.eq('面板寫退房時間', J(lim), J([true, true]));
    await t.ff('22:00');
    const night = await t.eval(d => d.objs().filter(x => x.id).map(x => x.id));
    const slept = await sleepFor(t, 480, null);
    t.eq('睡客床到早上 6:00：整晚沒人吵（川普睡隔壁床）', J([slept, await t.eval(d => d.TimeSystem.time.h)]), J([480, 6]));
    t.check('醒來時川普在自己床上、只有一個', await t.eval(d => {const l = d.objs().filter(x => x.id === 'trump'); return l.length === 1 && l[0].sta === 'sleep';}), J(night));
    const cap = await sleepFor(t, D, null);
    t.eq('睡過頭：最多睡到退房 12:00、退房後不能再睡', J([cap, await rest(), await t.q('inn.trump')]), J([360, false, 0]));
});
