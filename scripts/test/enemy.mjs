// 敵人（docs/combat-plan.md §3）：主動攻擊、叫同伴、重招預告、走位、中毒；node scripts/test/enemy.mjs
// 都在空地圖 maps/sandbox.json(24×16) 上擺角色，格子座標直接寫死
import {run} from './harness.mjs'

run('敵人', async t => {
    await t.newGame();
    await t.gotoMap('sandbox');

    // 頁面裡共用的小工具：__put(角色, x, y)、__pp(x, y)＝玩家搬過去、__clr()＝清場、__xy(誰)
    await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, P = d.GM.player;
        const Npc = map.constructor.classOf('npc');
        window.__put = (id, x, y, face=0) => {
            const p = map.tileToWorld(x, y), n = new Npc(gs, p.x, p.y);
            n.init_runtime(id);
            if (face) n.face({x:n.x + face*32, y:n.y});
            return n;
        };
        window.__pp = (x, y) => P.updatePos(map.tileToWorld(x, y));
        window.__xy = r => map.worldToTile(r.pos.x, r.pos.y);
        window.__clr = async () => {
            await new Promise(r => setTimeout(r, 400));     // 受傷動畫播完再收
            gs.roles.filter(r => r !== P).forEach(r => r._remove());
            d.GS.mode = d.GM.MODE.NORMAL;
            P.clearEffs();
            P.heal(9999);
        };
        window.__wait = async (ok, what='回合') => {for (let i = 0; i < 1000 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); if (!ok()) throw new Error(`${what}沒有跑完`);};
        P.takeDamage = (real => (dmg, by) => {(window.__dmg ??= []).push([by?.id, dmg.amount]); real({...dmg, amount:0}, by);})(P.takeDamage);     // 玩家不會死，只記傷害
    });
    // 玩家跳過 n 回合
    const turn = (n = 1) => t.eval(async (d, n) => {
        const p = d.GM.player;
        for (let i = 0; i < n; i++)
        {
            await window.__wait(() => p._resolve);
            const t0 = d.TimeSystem.ticks;
            p.next();
            await window.__wait(() => d.TimeSystem.ticks > t0 && p._resolve);
        }
    }, n);

    // ---- 主動攻擊、叫同伴 ----
    const rally = await t.eval(async d => {
        const P = d.GM.player, out = {};
        window.__pp(3, 8);
        const said = [];
        const spy = (r, tag) => {const s = r.speak, p = r.pop; r.speak = (w, ...a) => {if (w) said.push(tag + w); s(w, ...a);}; r.pop = (w, ...a) => {if (w === 'st-alert') said.push(tag + w); p(w, ...a);}; return r;};
        const a = spy(window.__put('bandit-4', 10, 8, -1), 'a');       // 看得到玩家
        const b = spy(window.__put('bandit-1', 17, 8, 1), 'b');        // 離 a 7 格、背對
        const c = spy(window.__put('rogue-1', 23, 8, 1), 'c');         // 離 a 13 格、離 b 6 格：不能轉叫
        const o = spy(window.__put('orc', 13, 3, 1), 'o');             // 不同類
        o.sensePlayer = () => null;
        out.hostile = a.isHostile();
        await a.think();
        out.said = said.join();
        out.to = JSON.stringify(b.bb.alarmPos) === JSON.stringify({x:P.pos.x, y:P.pos.y});
        out.far = c.bb.alarmPos ?? null;
        out.orc = o.bb.alarmPos ?? null;
        out.watch = d.Battle.watchers(a.scene).includes(b);
        await b.think();
        out.b = [b.bb.beh, window.__xy(b)[0], c.bb.alarmPos ?? null];
        said.length = 0;
        await a.think();
        out.again = said.join();
        await window.__clr();
        return out;
    });
    t.check('盜匪主動敵對', rally.hostile);
    t.eq('看到玩家：喊一聲、8 格內的同伴冒警覺圖示', rally.said, 'bst-alert,ast-rally');
    t.check('同伴記住玩家當時的位置、算盯著玩家', rally.to && rally.watch);
    t.eq('8 格外的聽不到', rally.far, null);
    t.eq('不同類的（獸人）不理', rally.orc, null);
    t.eq('被叫來的跑過來，不再往外叫', JSON.stringify(rally.b), JSON.stringify(['RESPOND', 16, null]));
    t.eq('每場只喊一次', rally.again, '');

    const hurt = await t.eval(async d => {
        const P = d.GM.player, out = {};
        window.__pp(3, 8);
        const duo = () => {
            const a = window.__put('bandit-4', 14, 8, 1), b = window.__put('bandit-1', 18, 8, 1);
            a.sensePlayer = b.sensePlayer = () => null;
            return [a, b];
        };
        let [a, b] = duo();
        const v = window.__put('guard-1', 14, 12, -1), fav = v.getFavor(P.id);
        a.emit(d.GM.EVT.UNDERATK, P.id);
        a.takeDamage({amount:-3}, P);
        out.called = !!b.bb.alarmPos;
        out.fav = v.getFavor(P.id) - fav;
        out.guard = v.bb.alarmPos ?? null;
        await window.__clr();
        [a, b] = duo();
        a.emit(d.GM.EVT.UNDERATK, P.id);
        a.takeDamage({amount:-9999}, P);
        out.silent = !b.bb.alarmPos;
        await new Promise(r => setTimeout(r, 1500));
        await window.__clr();
        return out;
    });
    t.check('挨打：叫同伴', hurt.called);
    t.eq('打盜匪：旁邊的守衛不扣好感', hurt.fav, 0);
    t.check('一擊打死來不及喊', hurt.silent);

    // ---- 重招 ----
    // 玩家站 p、敵人站 e：第一回合蓄力(回傳紅格)，玩家躲到 dodge(沒寫＝不躲)，之後每回合想一次直到打出去
    const heavy = (id, p, e, dodge) => t.eval(async (d, id, p, e, dodge) => {
        const P = d.GM.player, out = {};
        window.__pp(...p);
        const m = window.__put(id, ...e, -1);
        window.__dmg = [];
        await m.think();
        const w = m.bb.windup;
        if (!w) {out.none = m.bb.beh; await window.__clr(); return out;}
        out.id = w.id; out.left = w.left;
        out.cells = w.cells.map(c => c.join(',')).sort().join(' ');
        out.early = window.__dmg.length;
        out.cd = m.bb.abilities[w.id].remain;
        out.combat = d.Battle.on;
        if (dodge) window.__pp(...dodge);
        for (out.wait = 0; m.bb.windup && out.wait < 5; out.wait++) await m.think();
        out.dmg = window.__dmg.length;
        out.hurt = window.__dmg.some(x => x[1] < 0);
        out.effs = P.actives.map(x => x.id).join();
        out.at = window.__xy(m).join();
        out.p = window.__xy(P).join();
        out.dist = Math.max(...window.__xy(m).map((v, i) => Math.abs(v - window.__xy(P)[i])));
        await window.__clr();
        return out;
    }, id, p, e, dodge ?? null);
    // 擲骰會閃避：同一招最多試幾次，直到打中
    const land = async (...a) => {let r; for (let i = 0; i < 6; i++) {r = await heavy(...a); if (r.hurt) break;} return r;};

    const smash = await land('bandit-1', [6, 8], [7, 8]);
    t.eq('槌：面前 3 格', smash.cells, '6,7 6,8 6,9');
    t.check('蓄力那回合不打人、進冷卻、進戰鬥', smash.early === 0 && smash.cd === 4 && smash.combat, JSON.stringify(smash));
    t.eq('槌：下一回合打到、昏迷', [smash.wait, smash.dmg, smash.effs].join(), '1,1,stun');
    t.eq('槌：走開就打空', (await heavy('bandit-1', [6, 8], [7, 8], [5, 8])).dmg, 0);

    const snipe = await land('bandit-3', [4, 8], [8, 8]);
    t.eq('弓：直線 5 格', snipe.cells, '3,8 4,8 5,8 6,8 7,8');
    t.eq('弓：射中', [snipe.wait, snipe.dmg].join(), '1,1');
    t.eq('弓：側移一格就躲掉', (await heavy('bandit-3', [4, 8], [8, 8], [4, 7])).dmg, 0);

    const rush = await land('bandit-4', [6, 8], [9, 8]);
    t.eq('劍：直線 3 格', rush.cells, '6,8 7,8 8,8');
    t.eq('劍：衝到面前、擊退 1 格', [rush.at, rush.p].join(' '), '7,8 5,8');
    const rushMiss = await heavy('bandit-4', [6, 8], [9, 8], [6, 6]);
    t.eq('劍：躲掉時衝到底', [rushMiss.at, rushMiss.dmg].join(' '), '6,8 0');

    const fire = await land('bandit-5', [6, 8], [10, 8]);
    t.eq('法杖：3×3、玩家在邊上', fire.cells, '6,7 6,8 6,9 7,7 7,8 7,9 8,7 8,8 8,9');
    t.eq('法杖：打中會燃燒', [fire.dmg, fire.effs].join(), '1,burn');
    t.eq('法杖：退一步就躲掉', (await heavy('bandit-5', [6, 8], [10, 8], [5, 8])).dmg, 0);

    const bite = await land('wolf', [6, 8], [9, 8]);
    t.eq('狼：鎖定目標那一格', bite.cells, '6,8');
    t.eq('狼：撲到旁邊咬中、流血', [bite.at, bite.dmg, bite.effs].join(' '), '7,8 1 bleed');
    t.eq('狼：走開就咬空', (await heavy('wolf', [6, 8], [9, 8], [5, 8])).dmg, 0);

    const quake = await land('orc', [8, 8], [9, 8]);
    t.eq('獸人：身體外兩格一圈（5×5 少掉自己）', quake.cells.split(' ').length, 24);
    t.eq('獸人：蓄力 2 回合', [quake.left, quake.wait, quake.dmg].join(), '2,2,1');
    t.eq('獸人：走兩步躲掉', (await heavy('orc', [8, 8], [9, 8], [6, 8])).dmg, 0);

    const broke = await t.eval(async d => {
        const P = d.GM.player, out = {};
        const gfx = () => P.scene.children.list.filter(o => o.type === 'Graphics' && o.depth === 1).length;
        const start = async () => {window.__pp(6, 8); const m = window.__put('bandit-5', 10, 8, -1); await m.think(); if (!m.bb.windup) throw new Error('沒有蓄力'); return m;};
        const g0 = gfx();
        let m = await start();
        out.shown = gfx() - g0;
        m.addEffs([{scope:'target', id:'stun', type:'debuff', ctrl:true, dur:1}], 'target', 'hit');
        out.stun = [m.bb.windup, gfx() - g0, m.bb.abilities.e_fireblast.remain].join();
        await window.__clr();
        m = await start();
        window.__pp(9, 8);
        for (let i = 0; i < 8 && m.bb.windup; i++) await P.dashAttack(m, P.pos, {hits:[{pow:0.01}], knock:1, tag:'atk', scope:'dash'});
        out.knock = m.bb.windup === null;
        await window.__clr();
        m = await start();
        m.takeDamage({amount:-1}, P);
        out.hit = !!m.bb.windup;
        m.takeDamage({amount:-9999}, P);
        out.dead = [m.bb.windup, gfx() - g0].join();
        await new Promise(r => setTimeout(r, 1200));
        await window.__clr();
        // 打到自己人
        window.__pp(6, 8);
        m = window.__put('bandit-5', 10, 8, -1);
        await m.think();
        const pal = window.__put('bandit-1', 7, 7, 1), hits = [];
        pal.takeDamage = (dmg, by) => hits.push(by.id);
        await m.think();
        out.pal = hits.join();
        await window.__clr();
        return out;
    });
    t.eq('紅格畫出來', broke.shown, 1);
    t.eq('昏迷打斷：紅格消失、照樣進冷卻', broke.stun, ',0,4');
    t.check('擊退打斷', broke.knock);
    t.check('普通挨打不會打斷', broke.hit);
    t.eq('死掉：紅格馬上消失', broke.dead, ',0');
    t.eq('也會打到自己人', broke.pal, 'bandit-5');

    // ---- 走位 ----
    const walk = await t.eval(async d => {
        const P = d.GM.player, out = {}, nocd = m => {for (const a of Object.values(m.bb.abilities)) {a.remain = 99;}};
        const gap = m => Math.max(...window.__xy(m).map((v, i) => Math.abs(v - window.__xy(P)[i])));
        // 弓：貼近退一步、下一回合出手，不連退
        window.__pp(6, 8);
        let m = window.__put('bandit-3', 8, 8, -1); nocd(m); window.__dmg = [];
        await m.think(); out.kite = [gap(m), window.__dmg.length];
        window.__pp(7, 8);
        await m.think(); out.kite2 = [gap(m), window.__dmg.length];
        await window.__clr();
        // 隔牆不射
        window.__pp(6, 8);
        m = window.__put('bandit-3', 10, 8, -1); nocd(m); window.__dmg = [];
        const map = P.scene.map, wall = {x:map.tileToWorld(8, 8).x, y:map.tileToWorld(8, 8).y};
        map.updateBlock(wall, 1, {w:32, h:96}); m.sensePlayer = () => P;
        await m.think(); out.wall = window.__dmg.length;
        map.updateBlock(wall, -1, {w:32, h:96});
        await window.__clr();
        // 匕首：繞到背後(玩家面向右、匕首在右邊)
        window.__pp(6, 8); P.face({x:P.x + 32, y:P.y});
        m = window.__put('bandit-2', 9, 8, -1);
        for (let i = 0; i < 8 && window.__xy(m)[0] > 6; i++) await m.think();
        out.flank = window.__xy(m)[0];
        await window.__clr();
        // 獸人：兩回合走 1 格
        window.__pp(3, 8);
        m = window.__put('orc', 10, 8, -1); nocd(m);
        for (let i = 0; i < 4; i++) await m.think();
        out.slow = 10 - window.__xy(m)[0];
        await window.__clr();
        // 劍：站在法杖跟玩家中間等；玩家靠近才上
        window.__pp(4, 8);
        const staff = window.__put('bandit-5', 11, 8, -1); m = window.__put('bandit-4', 12, 9, -1); nocd(m); m.sensePlayer = () => P;
        for (let i = 0; i < 6; i++) await m.think();
        out.guard = window.__xy(m).join();
        window.__pp(7, 8);
        await m.think();
        out.up = window.__xy(m)[0];
        await window.__clr();
        // 狼群：三隻站不同邊
        window.__pp(8, 8);
        const ws = [12, 14, 16].map((x, i) => window.__put('wolf', x, 7 + i, -1));
        ws.forEach(w => {nocd(w); w.sensePlayer = () => P;});
        for (let i = 0; i < 12; i++) for (const w of ws) await w.think();
        out.ws = ws.map(w => window.__xy(w).join());
        out.pack = ws.every(w => w.inAttackRange(P));
        const side = w => {const b = w.gridBB; return Math.round(Math.atan2(b.y - P.pos.y, b.x - P.pos.x) / (Math.PI/2));};
        out.sides = new Set(ws.map(side)).size;
        await window.__clr();
        return out;
    });
    t.eq('弓：貼近先退一步，不出手', walk.kite.join(), '3,0');
    t.eq('弓：再貼近也不連退，出手', walk.kite2.join(), '2,1');
    t.eq('弓：隔牆不射', walk.wall, 0);
    t.check('匕首：不站正面，繞到側面或背後', walk.flank <= 6, String(walk.flank));
    t.eq('獸人：4 回合走 2 格', walk.slow, 2);
    t.eq('劍：擋在法杖前 2 格附近', walk.guard, '10,8');
    t.check('劍：玩家靠近就上', walk.up < 10, String(walk.up));
    t.check('狼群：三隻都貼上、不擠同一邊', walk.pack && walk.sides >= 2, JSON.stringify(walk));

    // ---- 中毒 ----
    const venom = await t.eval(async d => {
        const {computeDamage} = await import('/src/core/combat.js'), P = d.GM.player, real = Math.random;
        window.__pp(6, 8);
        const m = window.__put('bandit-2', 7, 8, -1), out = [];
        for (const [r, skill] of [[0.19, undefined], [0.21, undefined], [0.19, {hits:[{}]}]])
        {
            Math.random = () => r;
            try {computeDamage(m, P, skill);} finally {Math.random = real;}
            out.push(P.actives.filter(e => e.id === 'poison').length);
            P.clearEffs();
        }
        await window.__clr();
        return out.join();
    });
    t.eq('匕首普攻 20% 中毒，技能不會', venom, '1,0,0');

    // ---- 真的跑回合：全部一起上 ----
    await t.eval(() => {
        window.__pp(8, 8);
        window.__dmg = [];
        [['bandit-1', 11, 6], ['bandit-2', 12, 8], ['bandit-3', 14, 9], ['bandit-4', 13, 7], ['bandit-5', 14, 6], ['wolf', 11, 11], ['orc', 13, 12]].forEach(a => window.__put(...a, -1));
    });
    await turn(8);
    const melee = await t.eval(async d => {
        const by = [...new Set(window.__dmg.map(x => x[0]))], stuck = d.GM.player.scene.roles.filter(r => r.bb.windup && r.bb.windup.left > 2).length;
        await window.__clr();
        return {by, stuck, left:d.GM.player.scene.children.list.filter(o => o.type === 'Graphics' && o.depth === 1).length, alive:d.GM.player.isAlive};
    });
    t.check('七種敵人混戰 8 回合：大家都有出手、清場後沒有殘留紅格', melee.by.length >= 4 && !melee.stuck && !melee.left && melee.alive, JSON.stringify(melee));
});
