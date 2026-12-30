// 製作（com_craft.js、recipe.json）：配方看得到、材料夠做幾個、走持續動作扣材料給成品、中斷、工具、if；node scripts/test/craft.mjs
import {run} from './harness.mjs'

const now = d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
const has = (t, id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
const ids = (t, station) => t.eval((d, st) => d.GM.player.recipesAt(st).map(([id]) => id), station);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// hover 製作面板第一格材料：[info 有沒有出來, 標題, 價錢]
const hoverMat = t => t.eval(async d => {
    const s = d.Ui.get(d.UI.TAG.CRAFT)._materials[0], info = d.Ui.get(d.UI.TAG.INFO);
    info.hide(); s.over();
    await new Promise(r => setTimeout(r, d.GM.OVER_DELAY + 100));
    const texts = info.getAllChildren().map(o => o.text?.replace?.(/\[\/?b\]/g, '')).filter(x => typeof x === 'string');
    const gold = texts.find(x => x.includes('[img=gold]'));
    const out = [info.visible, texts[0] ?? '', gold ? +gold.split(' ').pop() : null];
    s.out();
    return out;
});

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
    const rows = t2 => t2.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._rows.map(b => `${b.rid}:${(b._img ?? b._bbc).alpha}`));
    await t.give('wood', 2 - await has(t, 'wood'));
    await t.page.keyboard.press('KeyC');
    await sleep(200);
    t.eq('按 C 打開製作面板', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).isOpen), true);
    const r1 = await rows(t);
    t.check('隨手做面板列出火把、沒有熟肉', r1.some(s => s.startsWith('torch:')) && !r1.some(s => s.startsWith('cooked_meat:')), r1.join(' '));
    t.eq('選中第一筆，數量 0', await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); return `${p._rid}:${p._n}`;}), `${r1[0].split(':')[0]}:0`);
    t.eq('數量 0：右下 0/單個、製作／－ 反灰、＋ 可按、進度條空白', JSON.stringify(await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT); p._select('torch');
        return [p._materials[0]._cnt.text.replace(/\[.*?\]/g, ''), p.$('make').input.enabled, p.$('dec').input.enabled, p.$('inc').input.enabled, `${p._bar.p.bbc.text}|${p._barTime.text}`, p._materials[0]._img.alpha];
    })), '["0/1",false,false,true,"|",1]');
    t.eq('數量 0：背包不夠一份＝右上右下橘字、圖示半透明、底色不變、不能拿', JSON.stringify(await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), r = d.DB.recipe('torch'), old = r.in, s = p._materials[0];
        r.in = {wood:3}; p._refreshSlots();
        const out = [s._have.text.includes('ffa040'), s._cnt.text.includes('ffa040'), s.enabled, s._img.alpha, s._disabled.fillAlpha];
        r.in = old; p._refreshSlots();
        return [...out, s._have.text.includes('ffa040'), s._cnt.text.includes('ffa040'), s._img.alpha, s._disabled.fillAlpha];
    })), '[true,true,false,0.5,0,false,false,1,0]');
    const woodInfo = JSON.stringify([true, await t.eval(d => d.DB.item('wood').lab), await t.eval(d => d.DB.item('wood').gold ?? null)]);
    t.eq('數量 0：hover 材料跳道具 info、價錢＝單價', JSON.stringify(await hoverMat(t)), woodInfo);
    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p.inc(); p.inc(); p.inc();});
    t.eq('＋ 不會超過材料夠做的數量（2 根木頭）', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._n), 2);
    t.eq('數量 2：hover 材料價錢還是單價', JSON.stringify(await hoverMat(t)), woodInfo);
    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p._onlyCan = true; p._fillList();});
    t.check('只顯示能做的：全部都能做', (await rows(t)).every(s => s.endsWith(':1')), (await rows(t)).join(' '));
    t.eq('材料不夠的配方：只有圖示變淡、底色不變', await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), r = d.DB.recipe('torch'), old = r.in;
        r.in = {wood:99}; p._onlyCan = false; p._fillList();
        const c = p._rows.find(c => c.rid === 'torch'), out = [c._img.alpha, c.getElement('background').alpha, c.alpha].join();
        r.in = old; p._onlyCan = true; p._fillList();
        return out;
    }), '0.7,1,1');
    // 版面：生產清單在上（露出至少 3 列 80 格、一列 5 格都在清單裡）、材料等在下
    const lay = () => t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), b = o => o.getBounds();
        const vis = id => p.$(id).visible;
        const m = p._materials.map(s => Math.round(b(s).width)), c = p._rows.map(s => Math.round(b(s).width));
        const root = b(p), bottom = b(p.$('make')).bottom, list = b(p._list);
        const cells = p._rows.slice(0, 5).map(b);
        return {size:[Math.round(root.width), Math.round(root.height)], slot:[...new Set([...m, ...c])], inside:bottom <= root.bottom, screen:root.bottom <= d.GM.h,
                order:list.bottom <= b(p._materials[0]).top, rows3:list.height >= 3 * 80 + 2 * 5,
                fit:cells.every(r => r.left >= list.left && r.right <= list.right), row:vis('stationRow'), fuel:vis('fuelBox'),
                gap:Math.round(cells[0].left - list.left)};
    });
    // 每個配方點一遍（多塞超長名字＋第 6 格），面板寬度都不能變；進度／燃燒也塞長字
    const widths = () => t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), W = o => Math.round(o.displayWidth);
        const out = new Set(), only = p._onlyCan, it = d.DB.item('torch'), lab = it.lab, des = it.des;
        const measure = () => p._rows.map(b => b.rid).forEach(rid => {p._select(rid); out.add([p, p._list].map(W).join());});
        const rid = p._rid, tab = p._tab;
        p._onlyCan = false;
        p._fillList();
        measure();
        const at = p._owner ? p.station : 'hand', grp = p._tab, extra = ['t_long', 't_x1', 't_x2', 't_x3', 't_x4', 't_x5'];
        for(const id of extra) {d.DB.recipes()[id] = {grp, at, in:{wood:1}, out:'torch', time:2, tool:'axe'};}
        for(const s of ['超長的名字超長的名字超長的名字', 'Tomato Veggie Soup With Extra Cheese', 'Supercalifragilisticexpialidocious'])
        {
            Object.defineProperty(it, 'lab', {value:s, configurable:true, writable:true});
            Object.defineProperty(it, 'des', {value:s.repeat(4), configurable:true, writable:true});
            p._fillList();
            measure();
            if(p._owner) {p._burn.setText(s); p.layout(); out.add([p, p._list].map(W).join());}
            p._bar.p.bbc.setText(s.repeat(2)); p.layout(); out.add([p, p._list].map(W).join());
        }
        const ys = new Set(p._rows.map(c => Math.round(c.getBounds().top)));
        const bag = d.Ui.get(d.UI.TAG.INV);
        const clear = !p._owner || p.getBounds().right <= bag.getBounds().left;
        for(const id of extra) {delete d.DB.recipes()[id];}
        Object.defineProperty(it, 'lab', {value:lab, configurable:true, writable:true});
        Object.defineProperty(it, 'des', {value:des, configurable:true, writable:true});
        p._onlyCan = only;
        p._tab = tab;
        p._fillList();
        if(rid) {p._select(rid);}
        return JSON.stringify([[...out].map(s => s.split(',')[0]), ys.size >= 2, clear]);
    });
    const FIXED = '[["475"],true,true]';
    t.eq('隨手做：寬度固定、超過 5 格換列', await widths(), FIXED);
    const h1 = await lay();
    t.eq('隨手做：475×655（格子撐開、離清單左邊 5）、格子 80、清單在材料格上面、露出 3 列、5 格放得下、都在面板裡', JSON.stringify([h1.size, h1.gap, h1.slot, h1.order, h1.rows3, h1.fit, h1.inside, h1.screen]), '[[475,655],5,[80],true,true,true,true,true]');
    t.eq('超長黃字提示：換行、不撐寬面板', JSON.stringify(await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), h = p.$('hint');
        p._setHint('很長的提示'.repeat(40)); p.layout();
        const out = [Math.round(p.displayWidth), h.height > 2 * h.style.fontSize.replace('px', '')];
        p._setHint(''); p.layout();
        return out;
    })), '[475,true]');
    t.eq('隨手做：沒有燃料／成品', h1.row, false);
    const tabs = await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), names = () => p._tabs.getButtonsSizer('top').buttons.map(b => b.name).join();
        const first = [names(), p._tab, p.$('title').getElement('label').getPlainText()];
        const btn = p._tabs.getButton('top', 1);
        p._tabs.emitButtonClick('top', 1);
        const second = [p._tab, p._rows.map(c => c.rid).join()];
        p._tabs.emitButtonClick('top', 0);
        return [...first, btn.name, ...second, p._rows.some(c => c.rid === 'torch')];
    });
    t.eq('隨手做：分頁照 grp（tool,food）、先選第一頁、標題＝隨手做；點第二頁只列料理', JSON.stringify(tabs), JSON.stringify(['tool,food', 'tool', '隨手做', 'food', 'food', 't_if,t_both', true]));
    const hov = await t.eval(async d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), info = d.Ui.get(d.UI.TAG.INFO), c = p._rows.find(c => c.rid === 'torch');
        info.hide(); c.over();
        await new Promise(r => setTimeout(r, d.GM.OVER_DELAY + 100));
        const texts = info.getAllChildren().map(o => o.text?.replace?.(/\[\/?b\]/g, '')).filter(x => typeof x === 'string').join('|'), shown = info.visible;
        c.out();
        c.leftButtonDown(5, 5);
        return [shown, texts.startsWith(d.DB.item('torch').lab), texts.includes('材料'), texts.includes('夠做'), p._rid, c.getElement('background').skin === 'slot-sel'];
    });
    t.eq('hover 配方格：道具資訊＋材料／夠做幾個；點＝選中亮框', JSON.stringify(hov), '[true,true,true,true,"torch",true]');
    t.eq('換配方數量歸 0', await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT)._n), 0);
    const hs = await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), s = p._materials[0];
        p._setNum(2);
        s.leftButtonDown(5, 5);
        const tr = (o, k) => o.getBounds()[k] - s.getBounds()[k];
        return [s._have.text.replace(/\[.*?\]/g, ''), s._cnt.text.replace(/\[.*?\]/g, ''), s.enabled,
                tr(s._have, 'top') < tr(s._cnt, 'top'), Math.abs(tr(s._have, 'right') - tr(s._cnt, 'right')) <= 1];
    });
    t.eq('隨手做：材料格右上＝背包有幾個、右下＝總數/單個、不能拿', JSON.stringify(hs), '["2","2/1",false,true,true]');
    t.eq('數量 1：右下照樣寫 單個/單個', await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), n = p._n;
        p._setNum(1); p._refreshSlots();
        const txt = p._materials[0]._cnt.text.replace(/\[.*?\]/g, '');
        p._setNum(n); p._refreshSlots();
        return txt;
    }), '1/1');
    const tc1 = await has(t, 'torch');
    const panel = () => t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT);
        return {open:p.isOpen, btn:p._make._text.text, bar:`${p._bar.p.bbc.text}|${p._barTime.text}`, val:+p._bar.p.bar.value.toFixed(2), rid:p._rid, n:p._n, sta:d.GM.player.sta,
};
    });
    const tTime = await t.eval(d => d.DB.recipe('torch').time);
    t.eq('沒在做：製作鈕＝製作、進度條＝預估（2 把）', JSON.stringify(await panel().then(s => [s.btn, s.bar, s.val])), JSON.stringify(['製作', `0/2|[img=ui-hourglass]${tTime * 2}`, 0]));
    t.eq('進度條文字：數量貼左、時間貼右，各離邊 10px', JSON.stringify(await t.eval(d => {
        const p = d.Ui.get(d.UI.TAG.CRAFT), b = p._bar.p.bar.getBounds(), l = p._bar.p.bbc.getBounds(), r = p._barTime.getBounds();
        return [Math.round(l.left - b.left), Math.round(b.right - r.right), Math.abs(l.centerY - b.centerY) < 1, Math.abs(r.centerY - b.centerY) < 1];
    })), '[10,10,true,true]');
    // 真的用滑鼠點製作鈕：點面板不能傳到 GameScene 當成「點畫面」中斷
    const clickMake = async () => {
        const p = await t.eval(d => {
            const ui = d.Ui.get(d.UI.TAG.CRAFT), b = ui._make.getBounds(), cx = b.centerX, cy = b.centerY;
            const cam = ui.scene.cameras.main;
            const sx = (cx - cam.worldView.x) * cam.zoom + cam.x, sy = (cy - cam.worldView.y) * cam.zoom + cam.y;
            const r = d.game.canvas.getBoundingClientRect();
            return {x: r.left + sx * r.width / d.GM.w, y: r.top + sy * r.height / d.GM.h};
        });
        await t.page.mouse.move(p.x, p.y);
        await t.page.mouse.click(p.x, p.y, {delay:80});
        await sleep(100);
    };
    await t.eval(d => {d.GM.CRAFT_SPEED = 400; d.Ui.get(d.UI.TAG.CRAFT)._onlyCan = false;});
    await clickMake();
    const s1 = await panel();
    t.eq('按製作（滑鼠）：面板開著、busy、鈕變取消', JSON.stringify([s1.open, s1.sta, s1.btn]), '[true,"busy","取消"]');
    t.check('做的時候：進度條整批剩餘時間', /^0\/2\|\[img=ui-hourglass\]\d+$/.test(s1.bar), s1.bar);
    t.eq('做的時候：數量鈕鎖住、點別的配方不換', JSON.stringify(await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p._select('t_both'); return [p._rid, p.$('inc').input.enabled, p.$('dec').input.enabled];})), '["torch",false,false]');
    await t.eval(d => {d.GM.CRAFT_SPEED = 20;});
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'面板做的火把'});
    await sleep(100);
    t.eq('面板做了 2 把', await has(t, 'torch'), tc1 + 2);
    const s2 = await panel();
    t.eq('做完：面板還開著、鈕變回製作、進度條歸零、數量歸 0', JSON.stringify([s2.open, s2.btn, s2.val, s2.rid, s2.n]), '[true,"製作",0,"torch",0]');

    await t.give('wood', 2);
    await t.eval(d => {d.GM.CRAFT_SPEED = 400; const p = d.Ui.get(d.UI.TAG.CRAFT); p.refresh(); p._select('torch'); p._setNum(2);});
    await clickMake();
    await t.waitFor(d => d.Ui.get(d.UI.TAG.CRAFT)._bar.p.bar.value > 0, {what:'進度條往前'});
    const mid = await panel();
    t.check('做到一半：進度條有往前', mid.val > 0 && mid.val < 0.5, `${mid.val} ${mid.bar}`);
    await clickMake();
    const s3 = await panel();
    t.eq('按取消（滑鼠）：idle、面板開著、鈕變回製作、數量歸 0', JSON.stringify([s3.sta, s3.open, s3.btn, s3.n]), '["idle",true,"製作",0]');
    t.eq('取消：木頭沒扣', await has(t, 'wood'), 2);

    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p.make();});
    t.eq('數量 0 按製作沒反應', await t.eval(d => d.GM.player.sta), 'idle');
    await t.eval(d => {const p = d.Ui.get(d.UI.TAG.CRAFT); p._setNum(1); p.make();});
    t.eq('再做一次是 busy', await t.eval(d => d.GM.player.sta), 'busy');
    await t.eval(d => d.Ui.get(d.UI.TAG.CRAFT).close());
    t.eq('隨手做：關面板＝取消', JSON.stringify(await t.eval(d => [d.GM.player.sta, d.GM.player.craftJob()])), '["idle",null]');
    await t.eval(d => {d.GM.CRAFT_SPEED = 30;});

    // 持續動作剛取消、那一回合還在等就換到沒載過的地圖：舊地圖的回合迴圈要停掉（以前會空轉卡死頁面）
    await t.eval(d => {d.GM.player.busy({speed:40, step:() => 'go'});});
    await new Promise(r => setTimeout(r, 400));
    await t.eval(d => {d.GM.player.stopBusy();});
    await t.gotoMap('m_00_00/trump-inn-f1');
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
        t.eq('灶：同樣大小，燃料／成品都在', JSON.stringify([h2.size, h2.slot, h2.order, h2.rows3, h2.inside, h2.row, h2.fuel]), '[[475,655],[80],true,true,true,true,true]');
        const sf = await t.eval(d => {
            const p = d.Ui.get(d.UI.TAG.CRAFT), b = o => o.getBounds(), f = b(p._fuel), o = b(p._output), m = b(p._materials[2]);
            return [p._tabs.getButtonsSizer('top').buttons.map(b => b.name).join(), Math.abs(f.top - o.top) < 1 && f.right < o.left, m.right < f.left, b(p._burn).top >= f.bottom, Math.abs(o.right - b(p._list).right) < 1, [f.left - m.right, o.left - f.right]];
        });
        t.eq('分頁鈕在面板的 layer 裡（不會蓋過 Info）', await t.eval(d => {
            const p = d.Ui.get(d.UI.TAG.CRAFT);
            return p._tabs.getButtonsSizer('top').buttons.every(b => b.displayList === p.displayList && b.getAllChildren().every(c => c.displayList === p.displayList));
        }), true);
        const [g1, g2] = sf.pop();
        t.check('灶：材料｜燃料｜成品等距', Math.abs(g1 - g2) < 1 && g1 > 0, `${g1} ${g2}`);
        t.eq('灶：分頁 food,material；燃料｜成品左右並排在材料右邊、燃燒字在燃料底下、成品格貼齊清單右邊', JSON.stringify(sf), '["food,material",true,true,true,true]');
        const info = await t.eval(async d => {
            const p = d.Ui.get(d.UI.TAG.CRAFT), I = d.Ui.get(d.UI.TAG.INFO);
            const text = () => I.getAllChildren().map(o => o.text?.replace?.(/\[\/?b\]/g, '')).filter(s => typeof s === 'string').join('|');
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
            const r = [slots, p.isOpen, d.GM.player.sta, work.materials[0].count, work.job.total, p._make._text.text, `${p._bar.p.bbc.text}|${p._barTime.text}`];
            const m = p._materials[0], txt = o => o.text.replace(/\[.*?\]/g, '');
            const slotTxt = `${txt(m._have)}|${txt(m._cnt)}|${m.preview}|${m.priceCount}`;
            p.close();
            return [...r, !!s.manufactureState().job, s.getLook(), slotTxt];
        });
        const slotTxt0 = started.pop();
        t.eq('有訂單但沒燃料：灶不起火', started.pop(), 'off');
        started.push(slotTxt0);
        t.eq('製作中材料格：右上＝背包剩幾個、右下＝工作站剩下的/單個、不是預覽（價錢照總價）', started.pop(), `${meat0 - 4}|4/1|false|undefined`);
        t.eq('工作站有六格材料／輸出／燃料，做四份：面板開著、玩家閒置、鈕變取消、進度條整批', JSON.stringify(started),
            JSON.stringify([[6,true,true,true], true, 'idle', 4, 4, '取消', `0/4|[img=ui-hourglass]${await t.eval(d => d.DB.recipe('cooked_meat').time * 4)}`, true]));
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
            const result = [work.burn, work.fuel, work.materials[0].count, p._fuel.content, p._fuel.enabled];
            const per = s.manufactureFuels()['ore-coal'];
            work.fuel = {id:'ore-coal', count:2};
            p._refreshSlots();
            const total = [p._burn.text.split('\n')[0], `[img=ui-fire] ${work.burn + 2 * per} 分`];
            work.fuel = null;
            p._refreshSlots();
            const bars = p._rows.length > 0 && p._rows.every(c => !c._bar.alpha && !c._progress.alpha && !c._times.alpha);
            p.close();
            return [...result, total, bars, s.getLook()];
        });
        const loadedLook = loadedFuel.pop();
        t.eq('生產清單格子不畫耐久／容量／次數', loadedFuel.pop(), true);
        const [burnTxt, burnWant] = loadedFuel.pop();
        t.eq('燃料圖示＝正在燒的剩餘＋燃料格數量×每個分鐘', burnTxt, burnWant);
        loadedFuel.push(loadedLook);
        t.eq('放燃料點燃：灶起火', loadedFuel.pop(), 'on');
        t.eq('燃料從包包拖進工作站，立即點燃且開始第一份；燃料格顯示燒的那種（count 0＝半透明）', JSON.stringify(loadedFuel), '[60,null,3,{"id":"ore-coal","count":0},true]');
        t.eq('燃料離開包包', await has(t, 'ore-coal'), 0);
        await t.gotoMap('m_00_00/house-02');
        await t.eval(async d => {await d.TimeSystem.inc(65);});
        await t.gotoMap('m_00_00/trump-inn-f1');
        const offMap = await t.eval(d => {
            const g = d.objs().find(g => g.usage === 'stove'), look = g.getLook();
            const s = g.manufactureState();
            return [s.output?.count, s.job?.done, s.materials[0]?.count, s.burn, s.burnId, look];
        });
        t.eq('重進地圖：燃料燒完在等＝火是熄的', offMap.pop(), 'off');
        t.eq('跨地圖生產三份，燃料耗盡後第四份等待', JSON.stringify(offMap), '[3,3,1,0,null]');
        t.eq('成品仍留在工作站', await has(t, 'cooked_meat'), cooked0);
        const collected = await t.eval(d => {
            const s = d.objs().find(g => g.usage === 'stove'), p = d.Ui.get(d.UI.TAG.CRAFT);
            p.show(s);
            const locked = s.takeManufacture(0, d.GM.player) === 0;
            const inventory = d.GM.player.storage;
            const bag = inventory.items;
            inventory.items = Array.from({length:inventory.capacity}, ()=>({id:'wood', count:d.DB.item('wood').cps}));
            const full = p._output.claim() === false && s.manufactureState().output.count === 3;
            inventory.items = bag;
            const O = d.Ui.get(d.UI.TAG.OPTION);
            const menu = slot => {O.close(); slot.rightButtonDown(10, 10); const r = O.isOpen ? Object.entries(O._items).filter(([, b]) => b.visible).map(([k]) => k).join() : null; O.close(); return r;};
            const menus = [menu(p._output), menu(p._materials[0]), menu(p._fuel)];
            const slots = [];
            d.Ui.get(d.UI.TAG.INV)._bag.loop(it=>slots.push(it));
            const empty = () => slots.find(it => it.enabled && it.isEmpty);
            const u = d.game.scene.getScene('UI').children.list.find(o => o.name === d.UI.TAG.DRAGGED).list[0];
            const held = () => u.visible ? `${u.content.id}:${u.content.count}` : null;
            const shown = () => JSON.stringify(p._output.content);
            const before = shown();
            p._output.leftButtonDown(10, 10);
            const picked = [shown(), held(), s.manufactureState().output];
            const dl = u._img.displayList;
            const cntTop = dl === u._cnt.displayList && dl.getIndex(u._cnt) > dl.getIndex(u._img);
            const a = empty();
            a.leftButtonDown(10, 10);
            const part = held();
            a.leftButtonDown(10, 10);
            const sameFull = held();
            const apple = slots.find(it => it.id === 'apple');
            apple.leftButtonDown(10, 10);
            const overSwap = held();
            p._output.leftButtonDown(10, 10);
            const backOut = held();
            empty().leftButtonDown(10, 10);
            apple.leftButtonDown(10, 10);
            const swapped = [held(), apple.id];
            empty().leftButtonDown(10, 10);
            const done = held();
            p.refresh();
            const waiting = shown();
            const btn = p._make._text.text;
            p.make();
            const none = shown();
            p.close();
            return {locked, full, menus, before, picked, cntTop, part, sameFull, overSwap, backOut, swapped, done, waiting, none, btn};
        });
        t.eq('材料鎖定、包滿領取時成品保留', JSON.stringify([collected.locked, collected.full]), '[true,true]');
        t.eq('右鍵：成品＝只有領取、生產中的材料／燒完沒燃料不跳', JSON.stringify(collected.menus), '["claim",null,null]');
        t.eq('拖成品＝整疊拿出來：工作站沒了、格子變正在做的半透明', JSON.stringify([collected.before, ...collected.picked]),
            JSON.stringify(['{"id":"cooked_meat","count":3}', '{"id":"cooked_meat","count":0}', 'cooked_meat:3', null]));
        t.check('拖曳圖的數字在圖片上層', collected.cntTop === true);
        t.eq('超過 cps：空格放 1 個剩 2、放滿的同種／不同種／成品格都不給放', JSON.stringify([collected.part, collected.sameFull, collected.overSwap, collected.backOut]),
            JSON.stringify(['cooked_meat:2', 'cooked_meat:2', 'cooked_meat:2', 'cooked_meat:2']));
        t.eq('剩 1 個（≤ cps）可以跟蘋果互換，蘋果再放空格', JSON.stringify([...collected.swapped, collected.done]), JSON.stringify(['apple:1', 'cooked_meat', null]));
        t.eq('成品格：領完還在做＝半透明→按製作鈕（取消）＝空', JSON.stringify([collected.waiting, collected.btn, collected.none]), JSON.stringify(['{"id":"cooked_meat","count":0}', '取消', 'null']));
        t.eq('三份成品進包包', await has(t, 'cooked_meat'), cooked0 + 3);
        t.eq('取消：未開始的第四份材料退回', await has(t, 'raw_meat'), meat0 - 3);

        await t.give('wood', 3);
        const charcoal0 = await has(t, 'charcoal');
        const burn = await t.eval(async d => {
            const s = d.objs().find(g => g.usage === 'stove'), player = d.GM.player;
            const ok = s.startManufacture('charcoal', 1, player);
            player.consumeItem({id:'wood', count:1});
            s.addManufactureFuel({id:'wood', count:1});
            const fire = [s.getLook(), s.ops().includes('use')];
            s.op('use'); s.op('unuse');
            fire.push(s.getLook());
            await d.TimeSystem.inc(10);
            fire.push(s.getLook());
            s.op('use'); fire.push(s.getLook(), s.ops().includes('unuse'));
            s.op('unuse'); fire.push(s.getLook());
            const work = s.manufactureState();
            const finished = [work.output?.id, work.output?.count, work.burn];
            await d.TimeSystem.inc(15);
            const idleBurn = s.manufactureState().burn;
            const p = d.Ui.get(d.UI.TAG.CRAFT);
            p.show(s);
            d.Ui.get(d.UI.TAG.OPTION).show(0, 0, p._output.acts, p._output);
            d.Ui.get(d.UI.TAG.OPTION).claim();
            const claimed = [s.manufactureState().output, p._output.content];
            const shown = () => JSON.stringify(p._fuel.content);
            const idle = shown();
            s.addManufactureFuel({id:'ore-coal', count:1});
            p.refresh();
            const other = shown();
            const u = d.game.scene.getScene('UI').children.list.find(o => o.name === d.UI.TAG.DRAGGED).list[0];
            const held = () => u.visible ? `${u.content.id}:${u.content.count}` : null;
            const slots = [];
            d.Ui.get(d.UI.TAG.INV)._bag.loop(it=>slots.push(it));
            const fuel = () => JSON.stringify(s.manufactureState().fuel);

            p._fuel.leftButtonDown(10, 10);
            const pick = [shown(), held(), fuel()];
            p._fuel.leftButtonDown(10, 10);
            const putBack = [shown(), held()];

            const woodSlot = slots.find(it => it.id === 'wood'), wood = woodSlot.content.count;
            woodSlot.leftButtonDown(10, 10);
            p._fuel.leftButtonDown(10, 10);
            const swap = [fuel(), held()];
            p._fuel.leftButtonDown(10, 10);
            const swapBack = [fuel(), held()];
            woodSlot.leftButtonDown(10, 10);
            const woodHome = [held(), woodSlot.id];

            const apple = slots.find(it => it.id === 'apple');
            apple.leftButtonDown(10, 10);
            p._fuel.leftButtonDown(10, 10);
            const notFuel = [held(), fuel()];
            apple.leftButtonDown(10, 10);

            p._fuel.leftButtonDown(10, 10);
            p.close();
            const closed = held();
            p.show(s);
            p._fuel.leftButtonDown(10, 10);
            const reopened = [held(), shown()];

            const mats = s.manufactureState();
            mats.materials[0] = {id:'raw_meat', count:1};
            p.refresh();
            p._materials[0].leftButtonDown(10, 10);
            const dragMat = [held(), s.manufactureState().materials[0]];
            p._materials[0].leftButtonDown(10, 10);
            const matRefuse = held();
            u.drop();
            const dropped = [held(), s.manufactureState().materials[0]];
            for(const i of [0, 1, 2, 3, 4, 5, 7]) {s.takeManufacture(i, player);}
            p.close();
            return {ok, fire, finished, idleBurn, claimed, idle, other, pick, putBack, wood, swap, swapBack, woodHome, notFuel, closed, reopened, dragMat, matRefuse, dropped};
        });
        t.eq('起火：在燒＝on、在燒時 use→unuse 不熄、做完（時間走、沒開面板）熄、use＝on（ops 換 unuse）、unuse 熄',
            JSON.stringify(burn.fire), JSON.stringify(['on', true, 'on', 'off', 'on', true, 'off']));
        t.eq('右鍵領取：成品進包包、工作站跟格子都空', JSON.stringify(burn.claimed), '[null,null]');
        t.eq('木炭配方可生產，閒置不消耗剩餘燃燒時間；燃料格：半透明木材→補煤實心', JSON.stringify([burn.ok, burn.finished, burn.idleBurn, burn.idle, burn.other]),
            JSON.stringify([true, ['charcoal', 1, 10], 10, '{"id":"wood","count":0}', '{"id":"ore-coal","count":1}']));
        t.eq('拖燃料＝拿出來：格子變燒的那種半透明、工作站沒燃料', JSON.stringify(burn.pick), JSON.stringify(['{"id":"wood","count":0}', 'ore-coal:1', 'null']));
        t.eq('拖出來的燃料放回燃料格', JSON.stringify(burn.putBack), JSON.stringify(['{"id":"ore-coal","count":1}', null]));
        t.eq('不同種燃料互換（兩個方向）、換上來的木材放回包包', JSON.stringify([...burn.swap, ...burn.swapBack, ...burn.woodHome]),
            JSON.stringify([`{"id":"wood","count":${burn.wood}}`, 'ore-coal:1', '{"id":"ore-coal","count":1}', `wood:${burn.wood}`, null, 'wood']));
        t.eq('不是燃料不給放', JSON.stringify(burn.notFuel), JSON.stringify(['apple:1', '{"id":"ore-coal","count":1}']));
        t.eq('關面板：拖著的燃料還在游標上，重開放得回去', JSON.stringify([burn.closed, ...burn.reopened]), JSON.stringify(['ore-coal:1', null, '{"id":"ore-coal","count":1}']));
        t.eq('拖材料格＝拿出來、材料格不收東西', JSON.stringify([...burn.dragMat, burn.matRefuse]), JSON.stringify(['raw_meat:1', null, 'raw_meat:1']));
        t.eq('點外面＝丟在地上', JSON.stringify(burn.dropped), JSON.stringify([null, null]));
        await sleep(300);
        t.check('地上有掉落的生肉', await t.eval(d => d.objs().some(g => g.isDrop && g.bb.content?.id === 'raw_meat')));
        t.eq('木炭領取進包包', await has(t, 'charcoal'), charcoal0 + 1);
    }

    // 工作台
    await t.gotoMap('m_00_00/house-02');
    const bench = await t.eval(d => {
        const b = d.objs().find(g => g.usage === 'bench');
        if (!b) return null;
        const p = d.Ui.get(d.UI.TAG.CRAFT);
        p._onlyCan = false;
        b.emit(d.GM.CRAFT, d.GM.player);
        const all = [], n = p._tabs.getButtonsSizer('top').buttons.length;
        for(let i = 0; i < n; i++) {p._tabs.emitButtonClick('top', i); all.push(...p._rows.map(r => r.rid));}
        p._tabs.emitButtonClick('top', 0);
        return [p.isOpen, p.station, all];
    });
    t.check('house-02 有工作台', bench !== null);
    if (bench)
    {
        t.eq('工作台：寬度固定、不疊到背包', await widths(), FIXED);
        const h3 = await lay();
        t.eq('工作台不用燃料：沒有燃料格、有成品', JSON.stringify([h3.size, h3.row, h3.fuel]), '[[475,655],true,false]');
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
            const woodOnGround = () => d.objs().filter(g => g.constructor.name === 'Pickup' && g.bb?.content?.id === 'wood').reduce((s, g) => s + g.bb.content.count, 0);
            const before = woodOnGround();
            b.cancelManufacture(player);
            const dropped = woodOnGround() - before;
            const empty = !b.manufactureState().materials.some(Boolean);
            player.storage.items = bag;
            return [dropped, empty, b.manufactureMax('plank', player) > 0];
        });
        t.eq('取消時包滿：未用材料丟在地上、工作站材料格清空、可以開新單', JSON.stringify(refund), '[1,true,true]');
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
