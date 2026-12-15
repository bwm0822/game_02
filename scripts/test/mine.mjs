// 挖礦（usage mine，docs/mining.md）：地圖上的礦石＝Fixture＋COM_Mine、要十字鎬（包包裡有就自動拿）、敲 3 下碎掉＝empty、鐵礦掉在地上、
// 存檔記採集狀態、重生時間到長回來、musk 賣十字鎬；node scripts/test/mine.mjs
import {run} from './harness.mjs'

run('mine', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x05');

    const ore0 = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const ores = d.objs().filter(o => o instanceof Fixture && o.bb.prefab === 'ore-iron-01');
        const ore = ores[0];
        window.__mn = {ore};
        return ore && {n: ores.length, p: ore.usage, caps: ore.caps.join(), coms: Object.keys(ore.coms).sort().join(), look: ore.getLook(),
                       act: Object.keys(ore.acts).join(), left: ore.act, i: !!ore.view.interactive, imgs: ore.view._parts.filter(e => e.holder?.visible).map(e => e.p.img).join()};
    });
    t.eq('地圖上的礦石：3 個、usage mine、COM_Mine、full、右鍵觀察＋挖礦、左鍵挖礦、可互動、圖 tiles:378', JSON.stringify(ore0),
         JSON.stringify({n: 3, p: 'mine', caps: 'mine', coms: 'harvest,view', look: 'full', act: 'observe,mine', left: 'mine', i: true, imgs: 'tiles:378'}));

    const noPick = await t.eval(async d => {
        const {ore} = window.__mn, p = d.GM.player;
        p.queryItem(i => d.DB.item(i.id)?.cat_sub?.includes('pickaxe')).forEach(i => p.removeItem(i));
        await ore.coms.harvest._onAct(p);
        return ore.coms.harvest._cur;
    });
    t.eq('沒十字鎬：挖不了', noPick, 3);

    await t.give('pickaxe');
    const mine = await t.eval(async d => {
        const {default: Pickup} = await import('/src/items/pickup.js');
        const {ore} = window.__mn, p = d.GM.player, h = ore.coms.harvest;
        const irons = () => d.objs().filter(o => o instanceof Pickup && o.bb.content?.id === 'iron').length;
        const n0 = irons();
        await h._onAct(p);
        await h._onAct(p);
        const mid = [h._cur, ore.getLook(), irons() - n0];
        await h._onAct(p);
        const imgs = ore.view._parts.filter(e => e.holder?.visible).map(e => e.p.img).join();
        return {mid, after: [ore.harvest, ore.getLook(), irons() - n0, 'mine' in ore.acts, imgs, !!p.findItem?.(e => e.id === 'pickaxe')],
                save: h.save()};
    });
    t.eq('敲兩下：還剩 1、還是 full、沒掉東西', JSON.stringify(mine.mid), JSON.stringify([1, 'full', 0]));
    t.eq('第三下：碎掉＝empty、掉一個鐵礦在地上、沒有挖的動作、換成碎石圖、十字鎬還在包包', JSON.stringify(mine.after),
         JSON.stringify([true, 'empty', 1, false, 'tiles:379', true]));
    t.check('存檔記 harvested＋respawnAt', mine.save.harvest?.harvested === true && !!mine.save.harvest.respawnAt);

    const re = await t.eval(d => {
        const {ore} = window.__mn, h = ore.coms.harvest;
        h._setHarvested(false);
        const back = [ore.harvest, ore.getLook(), 'mine' in ore.acts, h._cur];
        h.load({harvest: {harvested: true, respawnAt: d.TimeSystem.timeAfter(30)}});
        return {back, future: [ore.harvest, ore.getLook()]};
    });
    t.eq('長回來：full、可以再敲 3 下', JSON.stringify(re.back), JSON.stringify([false, 'full', true, 3]));
    t.eq('讀檔：重生時間還沒到＝碎石', JSON.stringify(re.future), JSON.stringify([true, 'empty']));

    const shop = await t.eval(d => {
        const musk = d.objs().find(o => o.id === 'musk');
        return !!musk?.queryItem?.(i => i.id === 'pickaxe')?.length || JSON.stringify(d.DB.role('musk')?.inv ?? {}).includes('"pickaxe"');
    });
    t.check('musk 賣十字鎬', shop);
});
