// 敵人（docs/combat-plan.md §3）：主動攻擊、叫同伴；node scripts/test/enemy.mjs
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
        const spy = (r, tag) => {const s = r.speak, p = r.pop; r.speak = (w, ...a) => {if (w) said.push(tag + w); s(w, ...a);}; r.pop = (w, ...a) => {if (w === '❗') said.push(tag + w); p(w, ...a);}; return r;};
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
    t.eq('看到玩家：喊一聲、8 格內的同伴冒 ❗', rally.said, 'b❗,a📢');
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

    await turn(1);
    t.check('回合照常跑', await t.eval(d => d.GM.player.isAlive));
});
