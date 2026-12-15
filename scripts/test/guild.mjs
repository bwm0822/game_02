// 組織／委託（docs/guild.md）：Org 入會／點數／升級＋禮物、Guild 布告（6:00 換、補算、篩選）、接受／上限、交貨／跑腿／討伐回報、
// 放棄／過期失敗、存讀；node scripts/test/guild.mjs
import {run} from './harness.mjs'

run('guild', async t => {
    await t.newGame();

    const start = await t.eval(d => {
        const {Guild, Org} = d;
        const b = Guild.board('guild');
        const board = [b.length, new Set(b).size, b.every(id => d.DB.request(id).rank === 'F')];
        Guild.state.board.guild = ['carp_for_inn', 'parcel_to_karen', 'wood_for_smith'];
        return {board, member: Org.isMember('guild'), err: Guild.accept('carp_for_inn'), members: Org.members().length};
    });
    t.eq('新遊戲：布告 3 張、不重複、都是 F 級', JSON.stringify(start.board), JSON.stringify([3, 3, true]));
    t.eq('沒入會：接不了、職銜分頁沒東西', JSON.stringify([start.member, start.err, start.members]), JSON.stringify([false, '_guild_not_member', 0]));

    const join = await t.eval(d => {
        const {Guild, Org, Quality} = d;
        const ok = Org.join('guild'), again = Org.join('guild');
        return {ok, again, q: Quality.get('guild.rank'), title: Org.title('guild'), members: JSON.stringify(Org.members()), max: Org.activeMax('guild'), size: Org.boardSize('guild')};
    });
    t.eq('入會：rank 1、F 級冒險者、職銜分頁一筆、上限 3、布告 3', JSON.stringify(join),
         JSON.stringify({ok: true, again: false, q: 1, title: 'F 級冒險者', members: JSON.stringify([{id: 'guild', lab: '冒險者公會', title: 'F 級冒險者', pts: 0, next: 50}]), max: 3, size: 3}));

    const carp = await t.eval(d => {
        const {Guild, Quality, GM} = d, p = GM.player;
        const err = Guild.accept('carp_for_inn');
        const after = [Guild.board('guild').includes('carp_for_inn'), Guild.active().map(a => a.id).join()];
        const pr0 = JSON.stringify(Guild.progress('carp_for_inn'));
        const sub0 = Guild.submit('carp_for_inn');
        p.reward([{type: 'item', id: 'fish_carp', count: 4}]);
        const pr1 = Guild.progress('carp_for_inn').ok;
        const gold0 = p.gold, fav0 = Quality.get('melanie.favor');
        const res = Guild.submit('carp_for_inn');
        const fish = p.queryItem(i => i.id === 'fish_carp').reduce((s, i) => s + i.count, 0);
        return {err, after, pr0, sub0, pr1, res: JSON.stringify(res), gold: p.gold - gold0, fav: Quality.get('melanie.favor') - fav0, fish,
                pts: Quality.get('guild.pts'), active: Guild.active().length, done: Guild.state.done.carp_for_inn};
    });
    t.eq('接受交貨：布告拿掉、進行中多一筆', JSON.stringify([carp.err, carp.after]), JSON.stringify([null, [false, 'carp_for_inn']]));
    t.eq('沒東西：進度 0/3、回報不了', JSON.stringify([carp.pr0, carp.sub0]),
         JSON.stringify([JSON.stringify({kind: 'item', list: [{id: 'fish_carp', n: 3, have: 0}], ok: false}), '_guild_not_ready']));
    t.eq('回報交貨：扣 3 條（剩 1）、金幣 +60、melanie 好感 +5、點數 10、沒升級、進行中清掉、done 1',
         JSON.stringify([carp.pr1, carp.res, carp.fish, carp.gold, carp.fav, carp.pts, carp.active, carp.done]),
         JSON.stringify([true, JSON.stringify({ups: []}), 1, 60, 5, 10, 0, 1]));

    const parcel = await t.eval(d => {
        const {Guild, Quality, GM} = d, p = GM.player;
        const salt = () => p.queryItem(i => i.id === 'salt').reduce((s, i) => s + i.count, 0);
        const s0 = salt();
        Guild.accept('parcel_to_karen');
        const got = salt() - s0;
        const dl = Guild.deliverable('karen').join(), dlOther = Guild.deliverable('melanie').length, ok0 = Guild.canSubmit('parcel_to_karen');
        const sent = Guild.deliver('parcel_to_karen'), again = Guild.deliver('parcel_to_karen');
        const fav0 = Quality.get('karen.favor'), whoFav0 = Quality.get('trump.favor');
        const res = Guild.submit('parcel_to_karen');
        return {got, dl, dlOther, ok0, sent, again, left: salt() - s0, res: typeof res, fav: Quality.get('karen.favor') - fav0, trump: Quality.get('trump.favor') - whoFav0, pts: Quality.get('guild.pts')};
    });
    t.eq('跑腿：接的時候給 2 包鹽、只有 karen 能收、送達前回報不了', JSON.stringify([parcel.got, parcel.dl, parcel.dlOther, parcel.ok0]),
         JSON.stringify([2, 'parcel_to_karen', 0, false]));
    t.eq('跑腿：送達扣掉鹽、不能送兩次、回報好感給收件人 karen（不是 trump）、點數 15',
         JSON.stringify([parcel.sent, parcel.again, parcel.left, parcel.res, parcel.fav, parcel.trump, parcel.pts]), JSON.stringify([true, false, 0, 'object', 5, 0, 15]));

    const fail = await t.eval(d => {
        const {Guild, Quality, GM, DB} = d, p = GM.player;
        const st = Guild.state;
        st.board.guild = ['parcel_to_karen', 'wood_for_smith'];
        const salt = () => p.queryItem(i => i.id === 'salt').reduce((s, i) => s + i.count, 0);
        Guild.accept('parcel_to_karen');
        const s1 = salt();
        Guild.abandon('parcel_to_karen');
        const r1 = [s1, salt(), Quality.get('guild.pts'), Guild.active().length];
        Guild.accept('wood_for_smith');
        const dl = Guild.deadline('wood_for_smith') - d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
        const t0 = {...d.TimeSystem.time};
        d.TimeSystem.time = d.TimeSystem.timeAfter(dl - 1);
        Guild.refresh();
        const before = Guild.active().length;
        d.TimeSystem.time = d.TimeSystem.timeAfter(1);
        Guild.refresh();
        const r2 = [dl, before, Guild.active().length, Quality.get('guild.pts')];
        d.TimeSystem.time = t0;
        return {r1, r2};
    });
    t.eq('放棄跑腿：收回鹽、扣 5 點（15→10）、進行中清掉', JSON.stringify(fail.r1), JSON.stringify([2, 0, 10, 0]));
    t.eq('過期：2 天後那一分鐘才失敗、扣 5 點（10→5）', JSON.stringify(fail.r2), JSON.stringify([2880, 1, 0, 5]));

    const rank = await t.eval(d => {
        const {Guild, Org, GM} = d, p = GM.player;
        const meat = () => p.queryItem(i => i.id === 'cooked_meat').reduce((s, i) => s + i.count, 0);
        const m0 = meat();
        const ups = Org.addPts('guild', 45).map(r => r.id).join();
        const title = Org.title('guild');
        const big = Org.addPts('guild', 1000).map(r => r.id).join();
        const down = Org.addPts('guild', -2000);
        return {ups, meat: meat() - m0, title, big, size: Org.boardSize('guild'), max: Org.activeMax('guild'), down: down.length, lv: Org.level('guild'), pts: Org.pts('guild')};
    });
    t.eq('升級：50 點升 E＋給 2 個熟肉；一次跨兩級 D、C；D 級布告 4、上限 4；扣到 0 不掉級',
         JSON.stringify(rank), JSON.stringify({ups: 'E', meat: 2, title: 'E 級冒險者', big: 'D,C', size: 4, max: 4, down: 0, lv: 4, pts: 0}));

    const kill = await t.eval(d => {
        const {Guild, GM} = d;
        Guild.state.board.guild = ['wolf_cull'];
        Guild.accept('wolf_cull');
        Guild.onKill('wolf', '', null);
        Guild.onKill('wolf', '', {});
        Guild.onKill('orc', '', GM.player);
        const p0 = Guild.progress('wolf_cull').list[0].have;
        for (let i = 0; i < 3; i++) Guild.onKill('wolf', 'wolves', GM.player);
        return {p0, ok: Guild.canSubmit('wolf_cull'), res: Guild.submit('wolf_cull') !== '_guild_not_ready'};
    });
    t.eq('討伐：別人殺的／別的怪不算、玩家殺 3 隻狼就能回報', JSON.stringify(kill), JSON.stringify({p0: 0, ok: true, res: true}));

    const wire = await t.eval(d => {
        const {Guild, GM, DB} = d;
        const v = d.objs().find(o => o !== GM.player && o.takeDamage && o.isAlive !== false && o.coms?.ai);
        DB._requestDB.cull_villager = {org: 'guild', who: 'xi', rank: 'F', days: 1, lab: 'x', need: {kill: {[v?.id]: 1}}, reward: {}};
        Guild.state.board.guild = ['cull_villager'];
        Guild.accept('cull_villager');
        v?.takeDamage({amount: -99999}, GM.player);
        const ok = Guild.canSubmit('cull_villager');
        Guild.abandon('cull_villager');
        delete DB._requestDB.cull_villager;
        return {found: !!v, ok};
    });
    t.eq('真的打死 NPC（npc._ondead 帶 attacker）會記討伐數', JSON.stringify(wire), JSON.stringify({found: true, ok: true}));

    const day = await t.eval(d => {
        const {Guild, DB, TimeSystem} = d;
        const st = Guild.state;
        DB._requestDB.once_only = {org: 'guild', who: 'xi', rank: 'F', w: 1000, days: 1, repeat: false, lab: 'x', need: {item: {wood: 1}}, reward: {}};
        DB._requestDB.never = {org: 'guild', who: 'xi', rank: 'F', w: 1000, days: 1, if: 'false', lab: 'x', need: {item: {wood: 1}}, reward: {}};
        st.done.once_only = 1;
        Guild.refresh();
        const day0 = st.day;
        const same = Guild.refresh();
        const t0 = {...TimeSystem.time};
        TimeSystem.time = {d: t0.d + 3, h: 5, m: 59};
        const r1 = Guild.refresh(), d1 = st.day;
        TimeSystem.time = {d: t0.d + 3, h: 6, m: 0};
        const r2 = Guild.refresh(), r3 = Guild.refresh();
        const b = Guild.board('guild');
        TimeSystem.time = t0;
        st.day = day0;
        delete DB._requestDB.once_only; delete DB._requestDB.never;
        return {same, r1, r2, r3, n: b.length, once: b.includes('once_only'), never: b.includes('never')};
    });
    t.eq('布告：同一天不換；睡 3 天到 5:59 換一次、6:00 再換一次、之後不換；repeat:false 做過的／if 不成立的不抽；D 級以上 4 張',
         JSON.stringify(day), JSON.stringify({same: false, r1: true, r2: true, r3: false, n: 4, once: false, never: false}));

    const keep = await t.eval(d => {
        const {Guild} = d;
        Guild.state.board.guild = ['carp_for_inn', 'wood_for_smith'];
        Guild.accept('carp_for_inn');
        return JSON.stringify({board: Guild.board('guild'), active: Guild.active().map(a => a.id), day: Guild.state.day, pts: d.Org.pts('guild'), lv: d.Org.level('guild')});
    });
    await t.gotoMap('m/m_04x00');
    const kept = await t.eval(d => JSON.stringify({board: d.Guild.board('guild'), active: d.Guild.active().map(a => a.id), day: d.Guild.state.day, pts: d.Org.pts('guild'), lv: d.Org.level('guild')}));
    t.eq('換地圖：布告、進行中、點數、等級都在（存在 Record.game）', kept, keep);

    const gone = await t.eval(d => {
        const {Guild, DB} = d;
        const r = DB._requestDB.carp_for_inn;
        delete DB._requestDB.carp_for_inn;
        const out = [Guild.board('guild').includes('carp_for_inn'), Guild.active().length];
        Guild.refresh();
        DB._requestDB.carp_for_inn = r;
        return out;
    });
    t.eq('request.json 拿掉的 id（mod）：布告／進行中當作沒有、不會當掉', JSON.stringify(gone), JSON.stringify([false, 0]));

    // 公會 house-03：櫃台擋路、委托板掛牆上（usage board、站點在它正下方）、妮可基嫚 08:00～20:00 站在櫃台後面 (4,2)
    await t.eval(d => {d.TimeSystem.time = {...d.TimeSystem.time, h: 10, m: 0};});
    await t.gotoMap('m_04x05/house-03');
    await t.waitFor(d => {
        const k = d.objs().find(o => o.id === 'kidman');
        const [tx, ty] = k ? d.game.scene.getScene('GameScene').map.worldToTile(k.x, k.y) : [];
        return tx === 4 && ty === 2;
    }, {what: '妮可基嫚走到櫃台後面 (4,2)'});
    const hall = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const map = d.game.scene.getScene('GameScene').map;
        const fx = d.objs().filter(o => o instanceof Fixture);
        const counter = fx.find(o => o.bb.prefab === 'counter-01'), board = fx.find(o => o.bb.prefab === 'board-01');
        const pt = board?.getPts(d.GM.player)?.[0];
        return {counter: !!counter, blocked: [3, 4, 5, 6].map(x => map.getWeightByTile(x, 3)).every(w => w === 0 || w >= 1000),
                board: board?.usage, label: board?.label, pt: pt && map.worldToTile(pt.x, pt.y).join(), walk: pt && map.getWeightByTile(...map.worldToTile(pt.x, pt.y)) > 0};
    });
    t.eq('house-03：櫃台擋住第 3 列 3～6、委託板 usage board、站點 (7,1) 走得到', JSON.stringify(hall),
         JSON.stringify({counter: true, blocked: true, board: 'board', label: '委託板', pt: '7,1', walk: true}));

    // UiBoard：委託板模式只能接／放棄，櫃台模式才有回報
    const ui = await t.eval(d => {
        const {Guild, GM, Ui, UI} = d;
        Guild.state.board.guild = ['carp_for_inn', 'wood_for_smith'];
        Guild.state.active = [];
        const board = d.objs().find(o => o.bb?.prefab === 'board-01');
        const acts = Object.keys(board.acts ?? {});
        board.emit(GM.BOARD, GM.player);
        const p = Ui.get(UI.TAG.BOARD);
        const items = l => p.$(l).getElement('panel').getElement('items').filter(c => c.$).map(c => {
            const go = c.$('go'), drop = c.$('drop');
            return `${go.rid}:${go.rexSizer.hidden ? '' : 'go'}${drop.rexSizer.hidden ? '' : '+drop'}`;
        });
        const open = [p.isOpen, p._org, p._mode, items('posted').join()];        const btn = p.$('posted').getElement('panel').getElement('items').find(c => c.$?.('go')?.rid === 'carp_for_inn').$('go');
        p.onGo(btn);
        const acc = [Guild.active().map(a => a.id).join(), items('posted').join(), items('active').join()];
        p.close();
        GM.player.reward([{type: 'item', id: 'fish_carp', count: 3}]);
        Ui.on(UI.TAG.BOARD, 'guild', 'counter');
        const cnt = items('active').join();
        const rb = p.$('active').getElement('panel').getElement('items').find(c => c.$?.('go')?.rid === 'carp_for_inn').$('go');
        const pts0 = d.Org.pts('guild');
        p.onGo(rb);
        const rep = [Guild.active().length, d.Org.pts('guild') - pts0];
        p.close();
        return {acts, open, acc, cnt, rep};
    });
    t.eq('委託板：有 board 動作、點了開委託板模式、布告只有接受鈕', JSON.stringify([ui.acts.includes('board'), ui.open]),
         JSON.stringify([true, [true, 'guild', 'board', 'carp_for_inn:go,wood_for_smith:go']]));
    t.eq('委託板接受：進行中多一筆、只有放棄鈕', JSON.stringify(ui.acc), JSON.stringify(['carp_for_inn', 'wood_for_smith:go', 'carp_for_inn:+drop']));
    t.eq('櫃台模式：進行中有回報＋放棄、回報完清掉＋點數 10', JSON.stringify([ui.cnt, ui.rep]), JSON.stringify(['carp_for_inn:go+drop', [0, 10]]));

    // 對話：入會、回報開櫃台、不在公會＝反灰、跑腿送達（_common）
    const opts = () => t.eval(d => {
        const k = d.objs().find(o => o.id === 'kidman');
        k.talk();
        const dlg = d.Ui.get(d.UI.TAG.DIALOG);
        const out = dlg.dialog.B.map(b => `${b.text}${b.enabled === false ? '(x)' : ''}`);
        dlg.close();
        return out;
    });
    const lv = await t.eval(d => {const v = d.Quality.get('guild.rank'); d.Quality.set('guild.rank', 0); return v;});
    const o0 = await opts();
    const said = await t.talk('kidman', '登記成冒險者', '登記');
    const joined = await t.eval(d => [d.Quality.get('guild.rank'), d.Org.title('guild')]);
    t.eq('沒入會：妮可基嫚有「登記成冒險者」、沒有「回報委託」', JSON.stringify([o0.includes('登記成冒險者'), o0.includes('回報委託')]), JSON.stringify([true, false]));
    t.eq('登記：rank 1、F 級冒險者、她說你現在是 F 級', JSON.stringify([...joined, said[2].includes('F 級')]), JSON.stringify([1, 'F 級冒險者', true]));
    await t.eval((d, lv) => d.Quality.set('guild.rank', lv), lv);

    const o1 = await opts();
    await t.talk('kidman', '回報委託');
    const counter = await t.eval(d => {const p = d.Ui.get(d.UI.TAG.BOARD); const r = [p.isOpen, p._mode, d.Ui.get(d.UI.TAG.DIALOG).isOpen]; p.close(); return r;});
    t.eq('會員：有「回報委託」、沒有「登記」；選了開櫃台模式、對話框關掉', JSON.stringify([o1.includes('回報委託'), o1.includes('登記成冒險者'), counter]),
         JSON.stringify([true, false, [true, 'counter', false]]));
    const off = await t.eval(d => {const m = d.Record.game.map; d.Record.game.map = 'm_04x05/house-10'; return m;});
    const o2 = await opts();
    await t.eval((d, m) => {d.Record.game.map = m;}, off);
    t.eq('不在公會（下班在家）：「回報委託」反灰', o2.includes('回報委託(x)'), true);

    const dv = await t.eval(d => {
        const {Guild, DB, GM} = d;
        DB._requestDB.to_kidman = {org: 'guild', who: 'xi', rank: 'F', days: 1, lab: 'x', need: {deliver: {to: 'kidman', items: {salt: 1}}}, reward: {}};
        Guild.state.board.guild = ['to_kidman'];
        Guild.state.active = [];
        Guild.accept('to_kidman');
        return GM.player.queryItem(i => i.id === 'salt').reduce((s, i) => s + i.count, 0);
    });
    const o3 = await opts();
    const said2 = await t.talk('kidman', '送委託的東西');
    const after = await t.eval(d => [d.Guild.active()[0]?.sent, d.GM.player.queryItem(i => i.id === 'salt').reduce((s, i) => s + i.count, 0)]);
    const o4 = await opts();
    t.eq('跑腿送達：收件人多「送委託的東西」、送了扣鹽標已送達、選項消失', JSON.stringify([o3.includes('送委託的東西'), said2[1].includes('收到了'), after, dv - after[1], o4.includes('送委託的東西')]),
         JSON.stringify([true, true, [true, dv - 1], 1, false]));

    const pages = await t.eval(d => {
        const misc = d.Ui.get(d.UI.TAG.MISC);
        misc.show();
        misc._tabs.pickPage('quest');
        const q = misc._quest._request('to_kidman');
        misc._tabs.pickPage('title');
        const title = misc._title._list.getElement('panel').getElement('items')[0]?.text ?? '';
        misc.close();
        d.Guild.abandon('to_kidman');
        delete d.DB._requestDB.to_kidman;
        return {q: [q.title, q.lines[0].text.includes('已送達')], title: title.includes('冒險者公會') && title.includes(d.Org.title('guild'))};
    });
    const dbg = await t.eval(d => {
        const g = d.Ui.get(d.UI.TAG.DEBUGER);
        g.show();
        const {Guild, Org} = d;
        Guild.state.board.guild = [];
        g.process('guild refresh');
        const n = Guild.board('guild').length;
        const p0 = Org.pts('guild');
        g.process('org pts guild 7');
        g.close();
        return [n, Org.pts('guild') - p0, n === Org.boardSize('guild')];
    });
    t.eq('除錯指令：guild refresh 重抽布告、org pts 加點數', JSON.stringify(dbg.slice(1)), JSON.stringify([7, true]));
    t.eq('任務頁有委託（進度已送達）、職銜頁列冒險者公會＋職銜', JSON.stringify(pages), JSON.stringify({q: ['x', true], title: true}));
});
