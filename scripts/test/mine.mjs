// 挖礦（usage mine，docs/mining.md）：地圖上的礦石＝Fixture＋COM_Mine、要十字鎬（包包裡有就自動拿）、敲 3 下碎掉＝整個移除（不佔格）、鐵礦掉在地上、
// 存檔記 removed＋respawnAt、重進地圖時重生時間到了長回來、musk 賣十字鎬；node scripts/test/mine.mjs
import {run} from './harness.mjs'

run('mine', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x05');

    const ore0 = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const ores = d.objs().filter(o => o instanceof Fixture && o.bb.prefab === 'vein-iron');
        const ore = ores[0];
        window.__mn = {ore};
        return ore && {n: ores.length, p: ore.usage, caps: ore.caps.join(), coms: Object.keys(ore.coms).sort().join(), look: ore.getLook(),
                       act: Object.keys(ore.acts).join(), left: ore.act, i: !!ore.view.interactive, imgs: ore.view._parts.filter(e => e.holder?.visible).map(e => e.p.img).join()};
    });
    t.eq('地圖上的礦石：3 個、usage mine、COM_Mine、full、右鍵觀察＋挖礦、左鍵挖礦、可互動、圖 vein-iron', JSON.stringify(ore0),
         JSON.stringify({n: 3, p: 'mine', caps: 'mine', coms: 'harvest,view', look: 'full', act: 'observe,mine', left: 'mine', i: true, imgs: 'vein-iron'}));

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
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, mapName = gs._data.map;
        const pos = {...ore.posG}, uid = ore.uid;
        const irons = () => d.objs().filter(o => o instanceof Pickup && o.bb.content?.id === 'ore-iron').length;
        const n0 = irons(), w0 = map.getWeight(pos);
        await h._onAct(p);
        await h._onAct(p);
        const mid = [h._cur, ore.getLook(), irons() - n0, !!ore.scene];
        await h._onAct(p);
        const rec = d.Record.game.scenes?.[mapName]?.prefab?.[uid];
        return {w0, mid, after: [!ore.scene, d.objs().includes(ore), irons() - n0, map.getWeight(pos), !!p.findItem?.(e => e.id === 'pickaxe')],
                rec: rec && [rec.removed, !!rec.respawnAt,
                             d.TimeSystem.toTotalMinutes(rec.respawnAt) - d.TimeSystem.toTotalMinutes(d.TimeSystem.time)]};
    });
    t.check(`礦石佔格（${mine.w0}）`, mine.w0 === 0 || mine.w0 >= 1000);
    t.eq('敲兩下：還剩 1、還是 full、沒掉東西、還在', JSON.stringify(mine.mid), JSON.stringify([1, 'full', 0, true]));
    t.eq('第三下：整個不見、掉一個鐵礦在地上、那格可以走、十字鎬還在包包', JSON.stringify(mine.after), JSON.stringify([true, false, 1, 1, true]));
    t.eq('存檔記 removed＋respawnAt（1 天後）', JSON.stringify(mine.rec), JSON.stringify([true, true, 1440]));

    const drops = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const map = d.game.scene.getScene('GameScene').map;
        const ore = d.objs().find(o => o instanceof Fixture && o.bb.prefab === 'vein-iron');
        const {x0, y0, x1, y1} = ore.footprint();
        const before = new Set(d.objs());
        for(let i = 0; i < 6; i++) {map.dropItem(ore, {id: 'ore-iron', count: 1});}
        const ps = d.objs().filter(o => !before.has(o));
        await new Promise(r => setTimeout(r, 1000));
        const ts = ps.map(p => map.worldToTile(p.x, p.y));
        ps.forEach(p => p._remove());
        const inBody = ts.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
        const inRing = ts.every(([x, y]) => x >= x0-1 && x <= x1+1 && y >= y0-1 && y <= y1+1);
        return {n: ps.length, inBody, inRing, kinds: new Set(ts.map(t => t.join())).size, below: ts.every(([x, y]) => y === y1+1 && x === x0)};
    });
    t.eq('掉落 6 次：都在礦石外面那一圈、不在佔格裡、不全是正下方', JSON.stringify([drops.n, drops.inBody, drops.inRing, drops.kinds > 1, drops.below]),
         JSON.stringify([6, false, true, true, false]));

    const count = () => t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        return d.objs().filter(o => o instanceof Fixture && o.bb.prefab === 'vein-iron').length;
    });
    await t.gotoMap('m/m_04x00');
    await t.gotoMap('m/m_04x05');
    const notYet = await count();
    await t.eval(d => {
        const recs = d.Record.game.scenes['m/m_04x05'].prefab;
        Object.values(recs).filter(r => r.removed).forEach(r => {r.respawnAt = d.TimeSystem.timeAfter(-10);});
    });
    await t.gotoMap('m/m_04x00');
    await t.gotoMap('m/m_04x05');
    t.eq('重進地圖：還沒到＝2 個、重生時間過了＝長回 3 個', JSON.stringify([notYet, await count()]), JSON.stringify([2, 3]));

    const shop = await t.eval(d => {
        const musk = d.objs().find(o => o.id === 'musk');
        return !!musk?.queryItem?.(i => i.id === 'pickaxe')?.length || JSON.stringify(d.DB.role('musk')?.inv ?? {}).includes('"pickaxe"');
    });
    t.check('musk 賣十字鎬', shop);
});
