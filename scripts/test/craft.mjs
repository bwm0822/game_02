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
    const lay = () => t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), b = o => o.getBounds();
        const vis = id => p.$(id).visible;
        const m = p._materials.map(s => Math.round(b(s).width));
        const root = b(p), bottom = b(p.$('make')).bottom;
        return {size:[Math.round(root.width), Math.round(root.height)], slot:[...new Set(m)], inside:bottom <= root.bottom, screen:root.bottom <= d.GM.h,
                order:b(p._detail).bottom <= b(p._materials[0]).top, detail:Math.round(b(p._detail).height), row:vis('stationRow'), fuel:vis('fuelBox'), act:vis('stationActions')};
    });
    // 每個配方點一遍（多塞一個超長名字的），面板／清單／說明框的寬度都不能變；long＝進度也塞長字
    const widths = () => t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), W = o => Math.round(o.displayWidth);
        const out = new Set(), only = p._onlyCan, it = d.DB.item('torch'), lab = it.lab, des = it.des;
        const measure = () => p._rows.map(b => b.rid).forEach(rid => {p._select(rid); out.add([p, p._list, p._detail].map(W).join());});
        const rid = p._rid;
        p._onlyCan = false;
        p._fillList();
        measure();
        const at = p._owner ? p.station : 'hand';
        d.DB.recipes().t_long = {grp:'tool', at, in:{wood:1}, out:'torch', time:2, tool:'axe'};
        for(const s of ['超長的名字超長的名字超長的名字', 'Tomato Veggie Soup With Extra Cheese', 'Supercalifragilisticexpialidocious'])
        {
            Object.defineProperty(it, 'lab', {value:s, configurable:true, writable:true});
            Object.defineProperty(it, 'des', {value:s.repeat(4), configurable:true, writable:true});
            p._fillList();
            measure();
            if(p._owner) {p._progress.setText(s); p.layout(); out.add([p, p._list, p._detail].map(W).join());}
        }
        const row = p._rows.find(b => b.rid === 't_long'), y = o => o.getBounds().top;
        const icon = [Math.round(row.displayHeight) > 40, Math.abs(y(row._icon) - y(row._text)) <= 1];
        const bag = d.Ui.get(d.UI.TAG.INV);
        const clear = !p._owner || p.getBounds().right <= bag.getBounds().left;
        delete d.DB.recipes().t_long;
        Object.defineProperty(it, 'lab', {value:lab, configurable:true, writable:true});
        Object.defineProperty(it, 'des', {value:des, configurable:true, writable:true});
        p._onlyCan = only;
        p._fillList();
        if(rid) {p._select(rid);}
        return JSON.stringify([[...out], icon, clear]);
    });
    const FIXED = '[["540,200,310"],[true,true],true]';
    t.eq('隨手做：寬度固定、長名換行圖示靠上', await widths(), FIXED);
    const h1 = await lay();
    t.eq('隨手做：540×670、格子 80、說明在材料格上面、都在面板裡', JSON.stringify([h1.size, h1.slot, h1.order, h1.inside, h1.screen]), '[[540,670],[80],true,true,true]');
    t.eq('隨手做：沒有燃料／成品那排跟領取鈕', JSON.stringify([h1.row, h1.act]), '[false,false]');
    const hs = await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), s = p._materials[0];
        s.leftButtonDown(5, 5);
        return [s._cnt.text.replace(/\[.*?\]/g, ''), s.enabled];
    });
    t.eq('隨手做：材料格寫「有／要」、不能拿', JSON.stringify(hs), '["2/2",false]');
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
        t.eq('灶：寬度固定、不疊到背包', await widths(), FIXED);
        const h2 = await lay();
        t.eq('灶：同樣大小，燃料／成品那排跟領取鈕都在', JSON.stringify([h2.size, h2.slot, h2.order, h2.inside, h2.row, h2.fuel, h2.act]), '[[540,670],[80],true,true,true,true,true]');
        t.check('灶的說明欄比隨手做矮，至少 150', h2.detail < h1.detail && h2.detail >= 150, `${h2.detail} / ${h1.detail}`);
        const info = await t.eval(async d => {
            const p = d.Ui.get(d.UI.TAG.CRAFT), I = d.Ui.get(d.UI.TAG.INFO);
            const text = () => I.getAllChildren().map(o => o.text).filter(s => typeof s === 'string').join('|');
            const sees = async () => {p._fuel.over(); await new Promise(r => setTimeout(r, 1500)); const s = I.isOpen ? text() : ''; p._fuel.out(); return s;};
            const empty = await sees();
            p._fuel.display({id:'wood', count:2}, true);
            const full = await sees();
            p._fuel.display(null, true);
            return [empty, full, d.DB.item('wood').lab, I.isOpen];
        });
        t.check('hover 空的燃料格：可用燃料＋各燒幾分鐘', info[0].includes('可用燃料') && info[0].includes('20 分鐘') && info[0].includes('60 分鐘'), info[0]);
        t.check('hover 有燃料的格子：物品資訊＋可用燃料', info[1].startsWith(info[2]) && info[1].includes('可用燃料'), info[1]);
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

        // 工作站：整批備料、等待燃料，離開地圖的時間也會結算
        await t.give('raw_meat', 4);
        await t.give('ore-coal', 1);
        const meat0 = await has(t, 'raw_meat'), cooked0 = await has(t, 'cooked_meat');
        const started = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove');
            const p = d.Ui.get(d.UI.TAG.CRAFT);
            p.show(s);
            p._select('cooked_meat');
            p._setNum(4);
            const slots = [p._materials.length, !!p._output, !!p._fuel, d.Ui.get(d.UI.TAG.INV).isOpen];
            p.make();
            const work = s.manufactureState();
            return [slots, p.isOpen, d.GM.player.sta, work.materials[0].count, work.job.total];
        });
        t.eq('工作站有六格材料／輸出／燃料，做四份後離開面板、玩家閒置', JSON.stringify(started), '[[6,true,true,true],false,"idle",4,4]');
        t.eq('整批材料先扣', await has(t, 'raw_meat'), meat0 - 4);
        await t.eval(async d => {await d.TimeSystem.inc(5);});
        t.eq('沒有燃料：不消耗備料、不產出成品', await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove').manufactureState();
            return `${s.materials[0].count}:${s.job.done}:${s.output}`;
        }), '4:0:null');
        const loadedFuel = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove'), p = d.Ui.get(d.UI.TAG.CRAFT);
            p.show(s);
            let slot;
            d.Ui.get(d.UI.TAG.INV)._bag.loop(it=>{if(it?.id === 'ore-coal') {slot = it;}});
            slot.leftButtonDown(10, 10);
            p._fuel.leftButtonDown(10, 10);
            const work = s.manufactureState();
            const result = [work.burn, work.fuel, work.materials[0].count];
            p.close();
            return result;
        });
        t.eq('燃料從包包拖進工作站，立即點燃且開始第一份', JSON.stringify(loadedFuel), '[60,null,3]');
        t.eq('燃料離開包包', await has(t, 'ore-coal'), 0);
        await t.gotoMap('m_04x05/house-02');
        await t.eval(async d => {await d.TimeSystem.inc(65);});
        await t.gotoMap('m_04x05/trump-inn-f1');
        const offMap = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove').manufactureState();
            return [s.output?.count, s.job?.done, s.materials[0]?.count, s.burn];
        });
        t.eq('跨地圖生產三份，燃料耗盡後第四份等待', JSON.stringify(offMap), '[3,3,1,0]');
        t.eq('成品仍留在工作站', await has(t, 'cooked_meat'), cooked0);
        const collected = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove'), p = d.Ui.get(d.UI.TAG.CRAFT);
            p.show(s);
            const locked = s.takeManufacture(0, d.GM.player) === 0;
            const inventory = d.GM.player.storage;
            const bag = inventory.items;
            inventory.items = Array.from({length:inventory.capacity}, ()=>({id:'wood', count:d.DB.item('wood').cps}));
            const full = s.takeAllManufacture(d.GM.player) === 0 && s.manufactureState().output.count === 3;
            inventory.items = bag;
            let slot;
            d.Ui.get(d.UI.TAG.INV)._bag.loop(it=>{if(it?.enabled && it.isEmpty && !slot) {slot = it;}});
            p._output.leftButtonDown(10, 10);
            slot.leftButtonDown(10, 10);
            const work = s.manufactureState();
            const count = work.output?.count ?? 0;
            p.takeAll();
            p.cancelJob();
            p.close();
            return [count, work.output, locked, full];
        });
        t.eq('拖曳遵守單格容量、全部領取、材料鎖定、包滿成品保留', JSON.stringify(collected), '[2,null,true,true]');
        t.eq('三份成品進包包', await has(t, 'cooked_meat'), cooked0 + 3);
        t.eq('取消：未開始的第四份材料退回', await has(t, 'raw_meat'), meat0 - 3);

        await t.give('wood', 2);
        const charcoal0 = await has(t, 'charcoal');
        const burn = await t.eval(async d => {
            const s = d.objs().find(g => g.usage === 'stove'), player = d.GM.player;
            const ok = s.startManufacture('charcoal', 1, player);
            player.consumeItem({id:'wood', count:1});
            s.addManufactureFuel({id:'wood', count:1});
            await d.TimeSystem.inc(10);
            const work = s.manufactureState();
            const finished = [work.output?.id, work.output?.count, work.burn];
            await d.TimeSystem.inc(15);
            const idleBurn = s.manufactureState().burn;
            s.takeAllManufacture(player);
            return [ok, finished, idleBurn];
        });
        t.eq('木炭配方可生產，閒置不消耗剩餘燃燒時間', JSON.stringify(burn), '[true,["charcoal",1,10],10]');
        t.eq('木炭領取進包包', await has(t, 'charcoal'), charcoal0 + 1);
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
        t.eq('工作台：寬度固定、不疊到背包', await widths(), FIXED);
        const h3 = await lay();
        t.eq('工作台不用燃料：沒有燃料格、有成品', JSON.stringify([h3.size, h3.row, h3.fuel, h3.act]), '[[540,670],true,false,true]');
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
        await t.give('wood', 2);
        const before = await has(t, 'wood');
        const result = await t.eval(async d => {
            const b = d.objs().find(g => g.usage === 'bench');
            const player = d.GM.player;
            const ok = b.startManufacture('plank', 2, player);
            await d.TimeSystem.inc(1);
            const state = b.manufactureState();
            const left = state.materials[0].count;
            b.cancelManufacture(player);
            return [ok, left, state.job, state.output];
        });
        t.eq('無燃料工作站：開始一份後取消、未完成成品不產出', JSON.stringify(result), '[true,1,null,null]');
        t.eq('取消只退未開始的材料', await has(t, 'wood'), before - 1);
        await t.give('wood', 2);
        const output = await t.eval(async d => {
            const b = d.objs().find(g => g.usage === 'bench'), player = d.GM.player;
            const first = b.startManufacture('plank', 1, player);
            await d.TimeSystem.inc(20);
            const blocked = b.manufactureMax('fishing_rod', player) === 0;
            const second = b.startManufacture('plank', 1, player);
            await d.TimeSystem.inc(20);
            const work = b.manufactureState();
            return [first, blocked, second, work.output?.id, work.output?.count];
        });
        t.eq('同一產品可追加訂單，其他產品需先領空輸出', JSON.stringify(output), '[true,true,true,"plank",4]');
        await t.give('wood', 2);
        const refund = await t.eval(d => {
            const b = d.objs().find(g => g.usage === 'bench'), player = d.GM.player;
            b.startManufacture('plank', 2, player);
            const bag = player.storage.items;
            player.storage.items = Array.from({length:player.storage.capacity}, ()=>({id:'wood', count:d.DB.item('wood').cps}));
            b.cancelManufacture(player);
            const held = b.manufactureState().materials[0]?.count;
            const blocked = b.manufactureMax('plank', player) === 0 && !b.canPickup();
            player.storage.items = bag;
            const received = b.takeManufacture(0, player);
            return [held, blocked, received, b.manufactureState().materials[0]];
        });
        t.eq('取消時包滿：未用材料留在格內，領回後清空', JSON.stringify(refund), '[1,true,1,null]');
    }

    // 換語言（固定文字在建面板時就定了，所以重建一個）：qps＝每個字串拉長一倍
    for (const lang of ['en', 'qps'])
    {
        await t.eval(async (d, lang) => {
            d.Record.setting.lang = lang;
            if(lang === 'en') {d.Lang.load(await (await fetch('/assets/lang/en.json')).json());}
            const old = d.Ui.get(d.UI.TAG.CRAFT);
            d.DB.load(old.scene);
            const p = new old.constructor(old.scene);
            p.show(d.objs().find(g => g.usage === 'bench') ?? null);
        }, lang);
        t.eq(`${lang}：寬度固定`, await widths(), FIXED);
        await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).close());
    }
});
