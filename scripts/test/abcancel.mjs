// 取消選取中的技能：Esc、右鍵空地；右鍵角色開選單不取消；選單動作先取消再做；node scripts/test/abcancel.mjs
import {run} from './harness.mjs'

run('abcancel', async t => {
    await t.newGame();

    await t.eval(async d => {
        const {Npc} = await import('/src/roles/npc.js');
        const {AbilitySlot} = await import('/src/ui/uiclass.js');
        const p = d.GM.player, gs = p.scene, map = gs.map, U = d.Ui, TAG = d.UI.TAG;
        const [px, py] = map.worldToTile(p.x, p.y);
        const at = map.tileToWorld(px + 1, py), b = new Npc(gs, at.x, at.y);
        b.init_runtime('guard-1');
        b.think = async () => {};
        p.learnAbility('fireball');
        p.setSlot(0, 'fireball');
        const main = U.get(TAG.MAIN);
        main.refresh();
        const slot = main.$type('abslot').find(s => s.id === 'fireball');
        const ground = p.pos;
        window.__c = {
            b, slot,
            sel: () => {if (AbilitySlot.selected) {AbilitySlot.selected.unselect();} slot.toggle(); return p.sta;},
            state: () => [p.sta, AbilitySlot.selected === slot, slot.getElement('background').strokeColor === d.GM.COLOR.RED].join(),
            // 真的事件流程：物件的 zone 先收到，再輪到場景
            right: who => {
                gs._ent = who;
                if (who) {who.view._zone.emit('pointerdown', {rightButtonDown: () => true});}
                const {x, y} = who?.pos ?? ground;
                gs.onPointerDown({x: 500, y: 400, worldX: x, worldY: y, rightButtonDown: () => true, leftButtonDown: () => false, middleButtonDown: () => false});
            },
            esc: () => gs.input.keyboard.emit('keydown-ESC'),
            opt: () => U.get(TAG.OPTION),
            cur: () => U.get(TAG.CURSOR)._key,
            remain: () => p.abilities.fireball.remain,
        };
    });

    const ON = 'ability,true,true', OFF = 'idle,false,false';
    const ev = body => t.eval(new Function('d', `const c = window.__c, p = d.GM.player, gs = p.scene; return (async () => {${body}})();`));

    t.eq('選取技能', await ev(`c.sel(); return c.state();`), ON);
    t.eq('Esc＝取消、紅框消失', await ev(`c.esc(); return c.state();`), OFF);
    t.eq('取消不進冷卻', await ev(`return c.remain();`), 0);
    t.eq('沒選技能按 Esc 沒事', await ev(`c.esc(); return c.state();`), OFF);

    t.eq('右鍵空地＝取消，這一下不跳地面選單', await ev(`p.canDig = () => true; c.sel(); c.right(null); return c.state() + '|' + !!c.opt().isOpen;`), OFF + '|false');
    t.eq('再按一次才跳', await ev(`c.right(null); const r = !!c.opt().isOpen; c.opt().close(); delete p.canDig; return r;`), true);
    t.eq('取消後重算路徑，不留選技能之前的', await ev(`c.sel(); const old = gs._path = {state: 1, old: true}; c.right(null); return gs._path !== old;`), true);
    t.eq('取消後游標還原', await ev(`c.sel(); gs._ent = null; gs.onPointerMove({x: 500, y: 400, worldX: c.b.x, worldY: c.b.y}); const a = c.cur(); c.esc(); return a + '|' + c.cur();`), 'aim|none');

    t.eq('右鍵角色＝開選單、技能留著', await ev(`c.sel(); c.right(c.b); return c.state() + '|' + !!c.opt().isOpen;`), ON + '|true');
    t.eq('觀察：技能留著', await ev(`c.opt().observe(); const o = d.Ui.get(d.UI.TAG.OBSERVE), r = c.state() + '|' + !!o.isOpen; o.close(); return r;`), ON + '|true');
    t.eq('選單點別的動作：先取消、做那個動作、沒放技能', await ev(`
        c.right(c.b);
        let used = 0, got = null;
        const use = p.useAbility, emit = c.b.aEmit;
        p.useAbility = async () => {used++;};
        c.b.aEmit = async act => {got = act;};
        c.opt().act({_key: 'talk'});
        await new Promise(r => setTimeout(r, 300));
        p.useAbility = use; c.b.aEmit = emit;
        return [c.state(), used, got, c.remain()].join('|');`), OFF + '|0|talk|0');
    t.eq('右鍵沒有選單的物件＝取消', await ev(`c.sel(); gs._ent = {acts: {}, getPts: () => [p.pos]}; gs.onPointerDown({x: 500, y: 400, worldX: p.x, worldY: p.y, rightButtonDown: () => true}); gs._ent = null; return c.state();`), OFF);
    t.eq('點同一格照舊取消', await ev(`c.sel(); c.slot.toggle(); return c.state();`), OFF);
});
