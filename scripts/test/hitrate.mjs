// 游標上方的命中率：普攻、單體技能、不顯示的情況、hover 不動屬性快取；node scripts/test/hitrate.mjs
import {run} from './harness.mjs'

run('hitrate', async t => {
    await t.newGame();

    // 敵人站在玩家右邊 n 格，不走不打
    await t.eval(async d => {
        const {Npc} = await import('/src/roles/npc.js');
        const p = d.GM.player, gs = p.scene, map = gs.map;
        const [px, py] = map.worldToTile(p.x, p.y);
        window.__at = n => map.tileToWorld(px + n, py);
        const spawn = (id, n) => {const at = window.__at(n), r = new Npc(gs, at.x, at.y); r.init_runtime(id); r.think = async () => {}; return r;};
        window.__b = spawn('bandit-4', 1);
        window.__g = spawn('guard-1', 2);
        window.__cur = d.Ui.get(d.UI.TAG.CURSOR);
        // 等場景真的跑過 3 幀(剛載入時一幀可能超過 200ms)
        window.__frame = async () => {for (let i = 0; i < 3; i++) await new Promise(r => gs.events.once('postupdate', r));};
        // 真的事件流程：over／out 由場景的 events 收
        window.__hover = async who => {if (gs._ent) gs.events.emit('out', gs._ent); if (who) gs.events.emit('over', who); await window.__frame(); return window.__cur._str;};
        // 選了技能時滑鼠移到 who 身上
        window.__aim = async who => {
            gs._ent = who;
            const {x, y} = who.pos;
            gs.onPointerMove({x: 500, y: 400, worldX: x, worldY: y});
            await window.__frame();
            return window.__cur._str;
        };
    });

    const base = await t.eval(async d => {
        const b = window.__b, p = d.GM.player;
        const {luckRate} = await import('/src/core/level.js');
        const {hitRate} = await import('/src/core/combat.js');
        const a = p.calcStats({stage: 'atk'}), s = b.calcStats({attacker: a});
        const acc = luckRate(a.acc, a.luk, Infinity), eva = luckRate(s.eva, s.luk);
        const want = Math.max(0, Math.min(0.99, acc, acc - eva));
        return {act: b.act, want, rate: hitRate(p, b), text: await window.__hover(b)};
    });
    t.eq('敵人左鍵＝攻擊', base.act, 'attack');
    t.check('命中率＝公式', Math.abs(base.want - base.rate) < 1e-9, JSON.stringify(base));
    t.eq('hover 敵人：游標上方顯示命中率', base.text, `${Math.floor(base.want * 100 + 1e-6)}%`);
    t.eq('移開就消失', await t.eval(() => window.__hover(null)), '');
    t.eq('左鍵不是攻擊的守衛：不顯示', await t.eval(() => window.__hover(window.__g)), '');

    const roll = await t.eval(async d => {
        const {computeDamage, hitRate} = await import('/src/core/combat.js');
        const p = d.GM.player, b = window.__b, rate = hitRate(p, b), old = Math.random, out = [];
        const add = b.addEffs, add2 = p.addEffs;
        b.addEffs = p.addEffs = () => {};
        for (const r of [rate - 0.001, rate + 0.001]) {Math.random = () => r; out.push(computeDamage(p, b).amount !== 0);}
        Math.random = old; b.addEffs = add; p.addEffs = add2;
        return out.join();
    });
    t.eq('實際擲骰的分界＝顯示的命中率', roll, 'true,false');

    const cache = await t.eval(async d => {
        const p = d.GM.player, b = window.__b;
        p.setDirty?.(); b.setDirty?.();
        const [p0, b0] = [p.total, b.total], js = JSON.stringify([p0, b0]);
        await window.__hover(b);
        return p.total === p0 && b.total === b0 && JSON.stringify([p.total, b.total]) === js;
    });
    t.check('hover 不動雙方的屬性快取', cache);

    const live = await t.eval(async () => {
        const b = window.__b;
        const before = await window.__hover(b);
        b.addEffs([{scope: 'target', id: 'strong', type: 'buff', key: 'eva', a: 0.3, dur: 20}], 'target', 'hit');
        await window.__frame();
        return {before: parseInt(before), after: parseInt(window.__cur._str)};
    });
    t.check('停著不動時敵人閃避變高：數字跟著掉', live.after < live.before, JSON.stringify(live));
    await t.eval(() => window.__b.clearEffs());

    const far = await t.eval(async d => {
        const b = window.__b, at = window.__at(6);
        const near = await window.__hover(b);
        b.setPosition(at.x, at.y);
        const s = await window.__hover(b), r = d.GM.player.inAttackRange(b);
        b.setPosition(window.__at(1).x, window.__at(1).y);
        return {near, s, r};
    });
    t.check('普攻射程外照樣顯示', !far.r && far.s === far.near, JSON.stringify(far));

    // ---- 技能 ----
    const ab = await t.eval(async d => {
        const p = d.GM.player, b = window.__b, out = {};
        const {hitRate} = await import('/src/core/combat.js');
        const pick = async (id, who) => {p.learnAbility(id); p.selectAbility(id); const s = await window.__aim(who); const key = window.__cur._key; return {s, key};};
        out.want = `${Math.floor(hitRate(p, b, d.DB.ability('fireball')) * 100 + 1e-6)}%`;
        out.fire = await pick('fireball', b);
        out.self = await window.__aim(p);
        b.setPosition(window.__at(9).x, window.__at(9).y);
        out.farFire = await window.__aim(b);
        b.setPosition(window.__at(1).x, window.__at(1).y);
        await window.__aim(b);
        p.unselectAbility();
        p.scene._ent = null;
        await window.__frame();
        out.cancel = window.__cur._str;
        await window.__hover(b);
        out.area = await pick('meteorshower', b);
        p.unselectAbility();
        out.group = await pick('combustion', b);
        p.unselectAbility();
        return out;
    });
    t.check('單體技能：準星上方顯示那個技能的命中率', ab.fire.key === 'aim' && ab.fire.s === ab.want, JSON.stringify(ab));
    t.eq('準星在自己身上：不顯示', ab.self, '');
    t.eq('技能射程外：不顯示', ab.farFire, '');
    t.eq('取消技能：消失', ab.cancel, '');
    t.eq('範圍技能（隕石）：不顯示', ab.area.s, '');
    t.eq('範圍技能（以自己為中心）：不顯示', ab.group.s, '');

    // 其他游標的字不碰
    const steal = await t.eval(async () => {await window.__hover(window.__b); window.__cur.set('pickup', '30%'); await window.__frame(); return window.__cur._str;});
    t.eq('偷竊的機率不會被蓋掉', steal, '30%');
});
