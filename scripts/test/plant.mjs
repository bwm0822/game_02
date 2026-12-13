// 植物（class chop／harvest，prefab 組）：地圖上的樹＝Fixture＋COM_Chop、look full／empty、要斧頭、砍 hits 下掉 drop、倒下 occlude none；
// 果樹摘 times 次每次得 yield、摘完 empty＋點不到、蘑菇摘完沒有圖；存檔記採集狀態、重生時間到＝長回來；node scripts/test/plant.mjs
import {run} from './harness.mjs'

run('plant', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x05');

    const tree0 = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const tree = d.objs().find(o => o instanceof Fixture && o.bb.prefab === 'tree-01');
        window.__pl = {tree};
        return tree && {p: tree.usage, caps: tree.caps.join(), coms: Object.keys(tree.coms).sort().join(), look: tree.getLook(), act: Object.keys(tree.acts).join(),
                        i: !!tree.view.interactive, occ: tree.occludeType === d.GM.OCCLUDE.SOLID};
    });
    t.eq('地圖上的樹：prefab tree＝class chop、COM_Chop、full、可互動、solid', JSON.stringify(tree0),
         JSON.stringify({p: 'chop', caps: 'chop', coms: 'harvest,view', look: 'full', act: 'chop', i: true, occ: true}));

    const noAxe = await t.eval(async d => {
        const {tree} = window.__pl, p = d.GM.player;
        p.queryItem(i => d.DB.item(i.id)?.cat_sub?.includes('axe')).forEach(i => p.removeItem(i));
        await tree.coms.harvest._onAct(p);
        return tree.coms.harvest._cur;
    });
    t.eq('沒斧頭：砍不了', noAxe, 3);

    await t.give('axe-1');
    const chop = await t.eval(async d => {
        const {default: Pickup} = await import('/src/items/pickup.js');
        const {tree} = window.__pl, p = d.GM.player, h = tree.coms.harvest;
        const woods = () => d.objs().filter(o => o instanceof Pickup && o.bb.content?.id === 'wood').length;
        const w0 = woods();
        await h._onAct(p);
        await h._onAct(p);
        const mid = [h._cur, tree.getLook(), woods() - w0];
        await h._onAct(p);
        return {mid, after: [tree.harvest, tree.getLook(), woods() - w0, tree.occludeType === d.GM.OCCLUDE.NONE, 'chop' in tree.acts],
                save: tree.coms.harvest.save()};
    });
    t.eq('砍兩下：還剩 1、還是 full、沒掉東西', JSON.stringify(chop.mid), JSON.stringify([1, 'full', 0]));
    t.eq('第三下：倒下＝empty、掉一個木頭、occlude none、沒有砍的動作', JSON.stringify(chop.after), JSON.stringify([true, 'empty', 1, true, false]));
    t.check('存檔記 harvested＋respawnAt', chop.save.harvest?.harvested === true && !!chop.save.harvest.respawnAt);

    const re = await t.eval(d => {
        const {tree} = window.__pl, h = tree.coms.harvest;
        h._setHarvested(false);
        const back = [tree.harvest, tree.getLook(), 'chop' in tree.acts, h._cur, tree.occludeType === d.GM.OCCLUDE.SOLID];
        h.load({harvest: {harvested: true, respawnAt: d.TimeSystem.timeAfter(-10)}});
        const past = [tree.harvest, tree.getLook()];
        h.load({harvest: {harvested: true, respawnAt: d.TimeSystem.timeAfter(30)}});
        return {back, past, future: [tree.harvest, tree.getLook()]};
    });
    t.eq('長回來：full、可以再砍 3 下、solid', JSON.stringify(re.back), JSON.stringify([false, 'full', true, 3, true]));
    t.eq('讀檔：重生時間過了＝不算採完', JSON.stringify(re.past), JSON.stringify([false, 'full']));
    t.eq('讀檔：重生時間還沒到＝empty', JSON.stringify(re.future), JSON.stringify([true, 'empty']));

    const pick = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        const mk = (prefab, uid) => {const go = new (Fixture.of('harvest'))(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = prefab; go.init_prefab(); return go;};
        const n = (id) => p.queryItem(i => i.id === id).reduce((s, i) => s + (i.count ?? 1), 0);
        const apple = mk('appletree', 987801), mush = mk('mushtree', 987802);
        const a0 = n('apple'), m0 = n('mushroom');
        const first = [apple.usage, Object.keys(apple.acts).join(), apple.getLook()];
        for (let i = 0; i < 3; i++) await apple.coms.harvest._onAct(p);
        const imgsOn = (go) => go.view._parts.filter(e => e.holder?.visible).map(e => e.p.img);
        const ap = [n('apple') - a0, apple.harvest, apple.getLook(), apple.view._zone.input.enabled, imgsOn(apple).join()];
        await mush.coms.harvest._onAct(p);
        const mu = [n('mushroom') - m0, mush.harvest, imgsOn(mush).length];
        [apple, mush].forEach(o => o._remove());
        [987801, 987802].forEach(u => delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[u]);
        return {first, ap, mu};
    });
    t.eq('果樹：class harvest、右鍵摘、full', JSON.stringify(pick.first), JSON.stringify(['harvest', 'harvest', 'full']));
    t.eq('果樹摘 3 次：得 3 個蘋果、empty、點不到、只剩光禿的樹', JSON.stringify(pick.ap), JSON.stringify([3, true, 'empty', false, 'free_005']));
    t.eq('蘑菇摘 1 次：得 1 個、採完沒有圖', JSON.stringify(pick.mu), JSON.stringify([1, true, 0]));
});
