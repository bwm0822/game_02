// 拖曳技能：圖示跟主畫面技能格一樣大（從技能格／技能樹拖都是），拖道具維持包包格大小：node scripts/test/abdrag.mjs
import {run} from './harness.mjs'

run('abdrag', async t => {
    await t.newGame();

    const r = await t.eval(async d => {
        const {default: UiDragged} = await import('/src/ui/uidragged.js');
        const {default: DragService} = await import('/src/services/dragService.js');
        const {Slot, AbilityItem} = await import('/src/ui/uiclass.js');
        const p = d.GM.player, main = d.Ui.get(d.UI.TAG.MAIN), drag = UiDragged.instance, out = {};
        const box = o => [o.displayWidth, o.displayHeight].map(Math.round).join('x');
        const size = o => `${box(o)} ${box(o._img)}`;

        p.learnAbility('fireball');
        p.setSlot(0, 'fireball');
        main.refresh();
        const slot = main.$type('abslot').find(s => s.id === 'fireball');
        const item = new Slot(drag.scene, d.GM.SLOT_SIZE, d.GM.SLOT_SIZE, 0);
        const dat = d.DB.item('helmet_01');
        const fake = Object.create(item, {content: {value: {id: 'helmet_01', count: 1}}, dat: {value: dat}, owner: {value: p}, dragOwner: {value: p}, gold: {value: 0}});

        UiDragged.set(fake);
        out.item = box(drag);
        UiDragged.empty();

        out.slot = size(slot);
        DragService.onAbilityDown(slot);
        out.fromSlot = size(drag);
        out.bg = !!drag.getElement('background');
        drag.setIcon('🔥');
        const emoji = main.$type('abslot').find(s => !s.id);
        emoji.setIcon('🔥');
        out.font = [drag._bbc.style.fontSize, emoji._bbc.style.fontSize].map(parseFloat);
        emoji.empty();
        UiDragged.empty();

        const node = new AbilityItem(drag.scene, 80, 80);
        node.set('fireball', 0, 0);
        DragService.onAbilityDown(node);
        out.fromTree = size(drag);
        UiDragged.empty();

        UiDragged.set(fake);
        out.itemAfter = box(drag);
        UiDragged.empty();
        node.destroy();
        item.destroy();
        return out;
    });

    t.eq('從技能格拖：跟技能格一樣大', r.fromSlot, r.slot);
    t.eq('從技能樹拖：也一樣大', r.fromTree, r.slot);
    t.eq('只有圖示、沒有底', r.bg, false);
    t.eq('emoji 圖示字級跟技能格一樣', r.font[0], r.font[1]);
    t.eq('拖道具維持 80', r.item, '80x80');
    t.eq('拖過技能再拖道具：變回 80', r.itemAfter, '80x80');
});
