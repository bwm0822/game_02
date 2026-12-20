// 製作（com_craft.js、recipe.json）：配方看得到、材料夠做幾個、走持續動作扣材料給成品、中斷、工具、if；node scripts/test/craft.mjs
import {run} from './harness.mjs'

const now = d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
const has = (t, id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
const ids = (t, station) => t.eval((d, st) => d.GM.player.recipesAt(st).map(([id]) => id), station);
const sleep = ms => new Promise(r => setTimeout(r, ms));

run('製作', async t => {
    await t.newGame();
    // 測試用配方：塞進 DB（tool＝要斧頭、if＝包包有蘋果才看得到、both＝隨手做跟灶都能做）
    await t.eval(d => Object.assign(d.DB.recipes(), {
        t_tool: {grp:'tool', at:'hand', in:{wood:1}, out:'torch', time:2, tool:'axe'},
        t_if:   {grp:'food', at:'hand', in:{wood:1}, out:'torch', time:2, if:'item:apple'},
        t_both: {grp:'food', at:['hand', 'stove'], in:{wood:1}, out:'torch', time:2},
    }));

    const bad = await t.eval(d => d.DB.itemIds().filter(id => (d.DB.item(id).effects ?? []).some(e => e.key === 'hunger' && (e.m ?? 0) > 0)));
    t.eq('所有食物的 hunger 都是負的（吃了變飽）', bad.join(), '');
    const h = await t.eval(d => {
        const p = d.GM.player, st = p._coms.stats._states;
        const use = id => p.use({id, content:{id, count:1}, dat:d.DB.item(id), empty() {}});
        st.hunger = 50; st.thirst = 50;
        use('cooked_meat');
        use('mushroom_soup');
        return [st.hunger, st.thirst];
    });
    t.eq('使用熟肉（-0.2）＋蘑菇湯（-0.25、口渴 -0.1）：飢餓 50→5、口渴 50→40', JSON.stringify(h), '[5,40]');

    const hand = await ids(t, null), stove = await ids(t, 'stove');
    t.check('隨手做看得到火把、看不到熟肉', hand.includes('torch') && !hand.includes('cooked_meat'), hand.join(','));
    t.check('灶只看得到自己的（熟肉），看不到隨手做的火把', stove.includes('cooked_meat') && !stove.includes('torch'), stove.join(','));
    t.check('at 寫陣列：隨手做跟灶都看得到', hand.includes('t_both') && stove.includes('t_both'));

    const w0 = await has(t, 'wood'), tc0 = await has(t, 'torch');
    t.eq('沒材料夠做 0 個', await t.eval((d, w) => d.GM.player.craftable('torch') - w, w0), 0);
    t.eq('沒材料按不下去', await t.eval(d => d.GM.player.craft('torch', 1)), false);
    t.eq('狀態還是 idle', await t.eval(d => d.GM.player.sta), 'idle');

    await t.give('wood', 3);
    t.eq('3 個木頭夠做 3 把', await t.eval(d => d.GM.player.craftable('torch')), w0 + 3);

    const t0 = await t.eval(now);
    t.eq('開始做 1 把', await t.eval(d => d.GM.player.craft('torch', 1)), true);
    t.eq('做的時候是 busy', await t.eval(d => d.GM.player.sta), 'busy');
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'等火把做好'});
    const dt = (await t.eval(now)) - t0;
    t.check('花了約 10 分鐘', dt >= 10 && dt <= 12, `走了 ${dt}`);
    t.eq('火把 +1', await has(t, 'torch'), tc0 + 1);
    t.eq('木頭 -1', await has(t, 'wood'), w0 + 2);

    t.eq('數量超過材料＝做到夠的為止', await t.eval(d => d.GM.player.craft('torch', 99)), true);
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'等兩把做好'});
    t.eq('又多 2 把', await has(t, 'torch'), tc0 + 3);
    t.eq('木頭用完', await has(t, 'wood'), w0);

    await t.give('wood', 3);
    await t.eval(d => {d.GM.CRAFT_SPEED = 100; d.GM.player.craft('torch', 3);});
    await t.waitFor((d, n) => d.GM.player.queryItem(i => i.id === 'torch').reduce((s, i) => s + i.count, 0) >= n, {what:'做好第 1 把'}, tc0 + 4);
    await sleep(150);
    await t.eval(d => {d.GM.player.busyClick({x:0, y:0}); d.GM.CRAFT_SPEED = 30;});
    t.eq('點畫面＝中斷', await t.eval(d => d.GM.player.sta), 'idle');
    t.eq('中斷：已做好的 1 把留著', await has(t, 'torch'), tc0 + 4);
    t.eq('中斷：正在做的那把不扣材料', await has(t, 'wood'), w0 + 2);

    t.check('要斧頭的配方看得到', (await ids(t, null)).includes('t_tool'));
    t.eq('沒斧頭夠做 0 個', await t.eval(d => d.GM.player.craftable('t_tool')), 0);
    t.eq('沒斧頭按不下去', await t.eval(d => d.GM.player.craft('t_tool', 1)), false);
    await t.give('axe-1', 1);
    t.check('有斧頭（包包裡）就能做', (await t.eval(d => d.GM.player.craftable('t_tool'))) > 0);
    await t.eval(d => d.GM.player.craft('t_tool', 1));
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'等 t_tool'});
    t.eq('斧頭沒被吃掉', await has(t, 'axe-1'), 1);

    t.check('if 不成立看不到', !(await ids(t, null)).includes('t_if'));
    t.eq('if 不成立做不了', await t.eval(d => d.GM.player.craft('t_if', 1)), false);
    await t.give('apple', 1);
    t.check('if 成立就看得到', (await ids(t, null)).includes('t_if'));

    t.eq('不在灶旁邊（station=null）做不了熟肉', await t.eval(d => d.GM.player.craft('cooked_meat', 1)), false);

    // 製作面板
    const rows = t2 => t2.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._rows.map(b => `${b.rid}:${b.alpha}`));
    await t.give('wood', 2 - await has(t, 'wood'));
    await t.page.keyboard.press('KeyC');
    await sleep(200);
    t.eq('按 C 打開製作面板', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).isOpen), true);
    const r1 = await rows(t);
    t.check('隨手做面板列出火把、沒有熟肉', r1.some(s => s.startsWith('torch:')) && !r1.some(s => s.startsWith('cooked_meat:')), r1.join(' '));
    t.eq('選中第一筆，數量 1', await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); return `${p._rid}:${p._n}`;}), `${r1[0].split(':')[0]}:1`);
    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p._select('torch'); p.inc(); p.inc(); p.inc();});
    t.eq('＋ 不會超過材料夠做的數量（2 根木頭）', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._n), 2);
    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p._onlyCan = true; p._fillList();});
    t.check('只顯示能做的：全部都能做', (await rows(t)).every(s => s.endsWith(':1')), (await rows(t)).join(' '));
    const tc1 = await has(t, 'torch');
    await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).make());
    t.eq('按製作：面板關起來', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).isOpen), false);
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'面板做的火把'});
    t.eq('面板做了 2 把', await has(t, 'torch'), tc1 + 2);

    await t.gotoMap('m_04x05/trump-inn-f1');
    const st = await t.eval(d => {
        const s = d.objs().find(g => g.usage === 'stove' || g.usage === 'pot');
        if(!s) return null;
        d.Ui.get(d.UI.TAG.CRAFT)._onlyCan = false;
        d.Ui.get(d.UI.TAG.CRAFT).show(s);
        return d.Ui.get(d.UI.TAG.CRAFT).station;
    });
    t.check('旅館有灶', st !== null);
    if (st !== null)
    {
        t.eq('灶的面板工作站＝stove', st, 'stove');
        const r2 = await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._rows.map(b => b.rid));
        t.check('灶的面板只有料理（有熟肉、沒有火把）', r2.includes('cooked_meat') && !r2.includes('torch'), r2.join(' '));
        await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).close());

        // 舊存檔：灶的 manu.storage 裡有東西 → 玩家用灶時還回包包，之後不存
        const salt0 = await has(t, 'salt');
        const back = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove');
            const com = s._coms.manu;
            com.load({manu:{storage:{capacity:-1, items:[{id:'salt', count:3}, null]}}});
            const before = JSON.stringify(com.save());
            s.emit(d.GM.CRAFT, d.GM.player);
            return [before, JSON.stringify(com.save()), d.Ui.get(d.UI.TAG.CRAFT).isOpen];
        });
        t.eq('舊存檔的東西先留著（存檔照存）', back[0], '{"manu":{"storage":{"items":[{"id":"salt","count":3}]}}}');
        t.eq('用灶：東西還完就不存了', back[1], '{}');
        t.eq('用灶：打開製作面板', back[2], true);
        t.eq('用灶：鹽回到包包', await has(t, 'salt'), salt0 + 3);
        await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).close());
    }

    // 工作台
    await t.gotoMap('m_04x05/house-02');
    const bench = await t.eval(d => {
        const b = d.objs().find(g => g.usage === 'bench');
        if (!b) return null;
        const p = d.Ui.get(d.UI.TAG.CRAFT);
        p._onlyCan = false;
        b.emit(d.GM.CRAFT, d.GM.player);
        return [p.isOpen, p.station, p._rows.map(r => r.rid)];
    });
    t.check('house-02 有工作台', bench !== null);
    if (bench)
    {
        t.eq('用工作台：打開面板、工作站＝bench', `${bench[0]}:${bench[1]}`, 'true:bench');
        const pts = await t.eval(d => {
            const b = d.objs().find(g => g.usage === 'bench');
            const map = d.game.scene.getScene('GameScene').map;
            const [px, py] = map.worldToTile(d.GM.player.x, d.GM.player.y);
            return (b.pts ?? b._pts ?? []).map(p => {
                const pos = {x:b.x + p.x, y:b.y + p.y};
                const [x, y] = map.worldToTile(pos.x, pos.y);
                return (x === px && y === py) || map.isStandable(pos);
            });
        });
        t.check('工作台的互動點都站得上去', pts.length === 2 && pts.every(Boolean), JSON.stringify(pts));
        t.check('工作台：只有木板、魚竿（沒有火把、熟肉）', ['plank', 'fishing_rod'].every(id => bench[2].includes(id)) && !['torch', 'cooked_meat'].some(id => bench[2].includes(id)), bench[2].join(' '));
        await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).close());
        const p0 = await has(t, 'plank');
        await t.give('wood', 1);
        t.eq('木板一次做 2 片', await t.eval(d => d.GM.player.craft('plank', 1, 'bench')), true);
        await t.waitFor(d => d.GM.player.sta === 'idle', {what:'等木板'});
        t.eq('木板 +2', await has(t, 'plank'), p0 + 2);
    }
});
