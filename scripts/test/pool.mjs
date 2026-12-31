// 挖水池養魚（com_dig.js、com_pool.js、manager/pools.js、data/pooldata.js）：規則、挖、合併／斷開、放魚、繁殖、釣魚、填平、裝水、蓋橋、存讀；node scripts/test/pool.mjs
import {run} from './harness.mjs'
import {components, maskOf, LAND, breed, bridgeOf} from '../../src/data/pooldata.js'
import {waterFrame} from '../../extensions/waterlayout.mjs'
import {shoreProfile} from '../townwater.mjs'

const has = (t, id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 頁面裡的小工具：map、每格水 at(i,j)（相對左上角那格）、池子摘要
const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player;
    const O = window.__o, at = (i, j) => map.tileToWorld(O[0] + i, O[1] + j);
    const cell = (i, j) => d.objs().find(g => g.usage === 'pool' && map.worldToTile(g.x, g.y + 16).join() === [O[0] + i, O[1] + j].join());
    const water = (i, j) => {const p = at(i, j); return map.addRuntime('pool', p.x, p.y - 16, {prefab:'pool-dug'});};
    const now = () => d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
    const sum = () => [...new Set(d.objs().filter(g => g.usage === 'pool' && !g.bb.wild).map(g => g.pool))].map(p => p.count + '/' + p.cap).sort().join(' ');
    const ids = (p) => p.water.fish.map(f => f.id).sort().join();
    const stand = (i, j) => {pl.removeWeight(); const p = at(i, j); pl.x = p.x; pl.y = p.y; pl.addWeight(); pl.updateDepth();};
    const wait = ms => new Promise(r => setTimeout(r, ms));`;
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;

run('水池', async t => {
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);

    // ---- 規則（純函式）----
    t.eq('相鄰才同一池：斜角不算', components(['0,0', '1,0', '2,1']).map(c => c.length).sort().join(), '1,2');
    const set = new Set(['0,0', '1,0', '0,1']);
    t.eq('岸邊形狀：內轉角與兩側銜接', maskOf(k => set.has(k), 0, 0), LAND.N | LAND.W | LAND.NE | LAND.SE | LAND.SW);
    const diagonal=12/Math.sqrt(2);
    const convex=shoreProfile(15,16-diagonal,16-diagonal), concave=shoreProfile(LAND.NW,diagonal-8,diagonal-8);
    t.check('外凸角、內凹角都是 12px 圓弧',Math.abs(convex.d)<1e-8&&Math.abs(concave.d)<1e-8);
    const continuous=horizontal=>{
        const cells=[];
        for(let y=-1;y<=(horizontal?1:2);y++) for(let x=-1;x<=(horizontal?2:1);x++)
        {
            if((x===0&&y===0)||(horizontal?x===1&&y===0:x===0&&y===1)) {continue;}
            cells.push(`${x},${y}`);
        }
        for(let bits=0;bits<2**cells.length;bits++)
        {
            const wet=new Set(['0,0',horizontal?'1,0':'0,1',...cells.filter((_,i)=>bits&(1<<i))]);
            const has=k=>wet.has(k), a=maskOf(has,0,0), b=maskOf(has,horizontal?1:0,horizontal?0:1);
            for(let i=0.5;i<32;i++)
            {
                const p=horizontal?shoreProfile(a,32,i):shoreProfile(a,i,32);
                const q=horizontal?shoreProfile(b,0,i):shoreProfile(b,i,0);
                if(Math.min(p.d,q.d)<12.5&&(Math.abs(p.d-q.d)>1e-8||Math.abs(p.n-q.n)>1e-8)) {return false;}
            }
        }
        return true;
    };
    t.check('所有相鄰水格的弧線與岸壁光照連續',continuous(true)&&continuous(false));
    const six = new Set(['0,0', '1,0', '2,0', '0,1', '1,1', '2,1']), on = new Set(['0,0', '1,0']);
    t.eq('橋面：接岸／接橋的邊打開、方向照接法', JSON.stringify(bridgeOf(k => six.has(k), k => on.has(k), 1, 0)), JSON.stringify({cut: 0, open: LAND.N | LAND.W, dir: 'h'}));
    const D = 1440, days = id => ({a:2, b:3})[id] ?? 0;
    const br = (n, cap, at, now) => {const born = breed(n, cap, at, now, days); return `${born.join('')}|${JSON.stringify(n)}|${JSON.stringify(at)}`;};
    t.eq('一條不會生', br({a:1}, 5, {}, 9*D), '|{"a":1}|{}');
    t.eq('兩條開始倒數', br({a:2}, 5, {}, 100), '|{"a":2}|{"a":100}');
    t.eq('補算：兩天一條、滿了就停', br({a:2}, 4, {a:0}, 9*D), 'aa|{"a":4}|{}');
    t.eq('混養各自倒數', br({a:2, b:2}, 9, {a:0, b:0}, 4*D), 'aba|{"a":4,"b":3}|{"a":5760,"b":4320}');
    t.eq('不足兩條：倒數取消', br({a:1}, 9, {a:0}, 9*D), '|{"a":1}|{}');

    await t.newGame();
    await t.gotoMap('m/m_00_00');
    // 找一塊 7×6 全部能挖的空地，玩家站左上角外圈；O＝裡面 5×4 的左上角
    const spot = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map;
        for(let y = 3; y < map.map.height - 10; y++) for(let x = 3; x < map.map.width - 10; x++)
        {
            let ok = true;
            for(let j = 0; j < 6 && ok; j++) for(let i = 0; i < 7 && ok; i++) {ok = map.canDig(map.tileToWorld(x+i, y+j));}
            if(ok) {window.__o = [x+1, y+1]; return [x, y];}
        }
        return null;
    });
    t.check('村子裡有一塊 7×6 能挖的地', !!spot, '');
    if(!spot) {return;}
    await ev(`stand(-1, 0); gs.cameras.main.centerOn(pl.x, pl.y);`);

    // ---- 挖 ----
    const menu = () => ev(`const opt = d.Ui.get(d.UI.TAG.OPTION); opt.close?.(); gs._ent = null; const p = at(0, 0);
        gs.groundOption({worldX:p.x, worldY:p.y, x:300, y:300});
        return opt.visible ? Object.entries(opt._items).filter(([, b]) => b.visible).map(([k]) => k).join() : '';`);
    t.eq('沒鏟子：右鍵空地沒有挖水池', await menu(), '');
    await t.give('shovel', 1);
    t.eq('有鏟子：右鍵空地有挖水池', await menu(), 'dig');
    await t.give('hoe', 1);
    t.eq('鋤頭＋鏟子：開墾、挖水池都有', await menu(), 'dig,till');
    await ev(`d.Ui.get(d.UI.TAG.OPTION).close();`);

    const t0 = await ev(`return now();`);
    const digP = ev(`const Spot = d.Ui.get(d.UI.TAG.OPTION).ent.constructor; await new Spot(gs, at(0, 0)).aEmit('dig', pl);
        const s = pl.sta; for(let i = 0; i < 200 && pl.sta === 'busy'; i++) {await wait(50);} return [s, pl.sta].join();`);
    t.eq('挖：進入持續動作、挖完回 idle', await digP, 'busy,idle');
    t.eq('挖好一格水', await ev(`return sum();`), '0/1');
    t.check('單格：使用預製水岸圖塊，中間在水裡、圓角外不在', await ev(`const p=cell(0,0), c=at(0,0), img=p.partsWhere(()=>true)[0].list[0]; return img.texture.key==='town-water-cells' && img.frame.name===${waterFrame(15)} && p.inWater(c) && !p.inWater({x:c.x-15,y:c.y-15});`));
    t.check('花了 3 回合左右', (await ev(`return now();`)) - t0 >= 2, '');
    t.eq('鏟子不消耗', await has(t, 'shovel'), 1);
    t.eq('水格擋路、不擋視線', await ev(`const p = at(0, 0); return [map.isWalkable?.(p) ?? map.getWeight(p) <= 0 , cell(0,0).caps.join()].join('|');`), 'true|scoop,pool');
    t.eq('水格不能再挖、不能開墾', await ev(`return [pl.canDig(at(0, 0)), pl.canTill(at(0, 0))].join();`), 'false,false');

    const stop = await ev(`const p = pl.dig(at(0, 1)); pl.stopBusy('cancel'); return [await p, sum(), pl.sta].join();`);
    t.eq('挖到一半取消＝沒挖', stop, 'false,0/1,idle');

    // ---- 擋路也可以挖 ----
    t.eq('唯一的通道也能挖', await ev(`const ws = [];
        const [tx, ty] = map.worldToTile(at(3, 2).x, at(3, 2).y);
        for(let x = 0; x < map.map.width; x++) {if(x !== tx) {const p = map.tileToWorld(x, ty); ws.push([p, map.getWeight(p)]); map.setWeight(p, 0);}}
        const r = pl.canDig(at(3, 2));
        ws.forEach(([p, w]) => map.setWeight(p, w));
        return r;`), true);

    // ---- 合併、放魚 ----
    await ev(`water(1, 0); water(2, 0);`);
    t.eq('接起來＝一池 3 格', await ev(`return sum();`), '0/3');
    t.eq('接起來後選用兩側有岸的預製圖塊', await ev(`return cell(1,0).partsWhere(()=>true)[0].list[0].frame.name;`),waterFrame(LAND.N|LAND.S|LAND.NE|LAND.SE|LAND.SW|LAND.NW));
    for(const id of ['raw_fish', 'fish_carp']) {await t.give(id, 5);}
    await ev(`cell(0, 0).emit('stock', pl);`);
    t.eq('放魚：開包包選一包的模式', await ev(`return [d.Ui.mode === d.UI.MODE.SOW, d.Ui.get(d.UI.TAG.INV).isOpen].join();`), 'true,true');
    await ev(`d.Ui.get(d.UI.TAG.INV).close(); d.Ui.setMode(d.UI.MODE.NORMAL);`);
    t.eq('放 1 條：包包少 1、池子多 1', [await ev(`return await cell(0, 0).sow(pl, 'raw_fish');`), await has(t, 'raw_fish'), await ev(`return sum();`)].join(), 'true,4,1/3');
    t.eq('不是魚放不進去', await ev(`return await cell(0, 0).sow(pl, 'shovel');`), false);
    await ev(`await cell(0, 0).sow(pl, 'raw_fish'); await cell(1, 0).sow(pl, 'fish_carp');`);
    t.eq('混養、滿 3 條', await ev(`return sum() + ' ' + ids(cell(2, 0).pool);`), '3/3 fish_carp,raw_fish,raw_fish');
    t.eq('滿了不能放：沒扣魚、動作灰掉', [await ev(`return await cell(0, 0).sow(pl, 'raw_fish');`), await has(t, 'raw_fish'), await ev(`return cell(0, 0)._acts.stock === d.GM.DIS;`)].join(), 'false,3,true');
    await sleep(3000);
    t.check('魚都在水裡游', await ev(`const p = cell(0, 0); return p.fishShadows.length === 3 && p.fishShadows.every(s => p.inWater(s));`), '');

    // ---- 繁殖 ----
    await ev(`water(3, 0); water(4, 0);`);
    t.eq('挖大：魚留著、開始倒數', await ev(`return sum() + ' ' + JSON.stringify(cell(0, 0).pool.due());`), '3/5 {"raw_fish":2880}');
    t.eq('觀察顯示', await ev(`return cell(0, 0).poolStatus().join('／');`), '養了 3／5 條魚／生魚 2 條，約 2 天後多一條／鯉魚 1 條');
    await t.eval(d => d.TimeSystem.inc(2880));
    t.eq('兩天後多一條生魚', await ev(`return sum() + ' ' + ids(cell(0, 0).pool);`), '4/5 fish_carp,raw_fish,raw_fish,raw_fish');
    await t.eval(d => d.TimeSystem.inc(1440));

    // ---- 存讀、離開時補算 ----
    await t.gotoMap('m_00_00/house-02');
    await t.eval(d => d.TimeSystem.inc(1440));
    await t.gotoMap('m/m_00_00');
    t.eq('離開再回來：倒數接著算（前後各一天）、滿了停', await ev(`return sum() + ' ' + ids(cell(4, 0).pool) + JSON.stringify(cell(0, 0).pool.due());`),
        '5/5 fish_carp,raw_fish,raw_fish,raw_fish,raw_fish{}');

    // ---- 釣魚、裝水 ----
    await ev(`stand(0, 1);`);
    t.eq('水沒有預設動作（左鍵只走過去）', await ev(`return cell(0, 0).act ?? '-';`), '-');
    await t.give('fishing_rod', 1);
    await ev(`await cell(0, 0).aEmit('fish', pl);`);
    t.eq('開始瞄準', await ev(`return pl.sta;`), 'aim');
    await ev(`pl.aimPick(at(1, 0));`);
    await t.waitFor(d => d.GM.player.sta === 'busy', {what:'拋竿'});
    t.eq('釣魚中不能填', await ev(`return await cell(0, 0).bury(pl);`), false);
    const bag = await ev(`return pl.queryItem(i => d.DB.item(i.id).fish).reduce((s, i) => s + i.count, 0);`);
    await ev(`const w = cell(0, 0).pool.water; w._roll = () => 0; w.fish[0].g.setPosition(w._angler.x + 15, w._angler.y);`);
    await t.waitFor(d => !!d.objs().find(g => g.usage === 'pool' && !g.bb.wild).pool.water._angler?.biting, {what:'咬鉤'});
    await ev(`const w = cell(0, 0).pool.water; pl.busyClick({x:0, y:0}); for(let i = 0; i < 100 && !w._angler.bar; i++) {await wait(10);}
        Object.assign(w._angler.bar.meter, {t:300, pos:0.5}); pl.busyClick({x:0, y:0});`);
    await t.waitFor(d => d.GM.player.sta === 'idle', {what:'釣完'});
    t.eq('釣一條少一條', [await ev(`return sum();`), await ev(`return pl.queryItem(i => d.DB.item(i.id).fish).reduce((s, i) => s + i.count, 0);`) - bag].join(), '4/5,1');
    t.eq('可以裝水', await ev(`return cell(0, 0)._acts[d.GM.FILL] === d.GM.EN;`), true);

    // ---- 填平：斷開、裝不下先問 ----
    await ev(`stand(2, 1); const p = cell(0, 0).pool; [...p.water.fish].forEach(f => p.water.remove(f));
        for(const [id, x] of [['raw_fish', 0], ['raw_fish', 0], ['fish_carp', 3], ['fish_carp', 4]]) {const c = at(x, 0); p.add(id, c);} p.update();`);
    const conf = `const c = d.Ui.get(d.UI.TAG.CONFIRM);`;
    t.eq('填中間：裝得下不問、斷成兩池照位置分', await ev(`${conf} const r = await cell(2, 0).bury(pl); return [r, c.isOpen, sum(), ids(cell(0, 0).pool), ids(cell(4, 0).pool)].join('|');`),
        'true|false|2/2 2/2|raw_fish,raw_fish|fish_carp,fish_carp');
    t.eq('填平的地可以再挖', await ev(`return pl.canDig(at(2, 0));`), true);
    const ask = await ev(`${conf} stand(0, 1); const r = cell(0, 0).bury(pl); await wait(100); const s = c._msg.text; c.cancel(); return [await r, s, sum()].join('|');`);
    t.eq('裝不下：先問、取消＝不動', ask, 'false|填掉之後裝不下，會少 1 條魚，確定嗎？|2/2 2/2');
    t.eq('確定：多的魚消失', await ev(`${conf} const r = cell(0, 0).bury(pl); await wait(100); c.confirm(); return [await r, sum()].join('|');`), 'true|1/1 2/2');
    await ev(`water(2, 0);`);
    t.eq('重新接起來：魚合在一起', await ev(`return sum() + ' ' + ids(cell(2, 0).pool);`), '3/4 fish_carp,fish_carp,raw_fish');

    await t.eval(d => d.GM.player.consumeItem({id:'shovel', count:1}));
    t.eq('沒鏟子不能填', await ev(`stand(1, 1); return await cell(1, 0).bury(pl);`), false);
    await ev(`const p = cell(1, 0).pool; [...p.water.fish].forEach(f => p.water.remove(f)); await cell(1, 0).aEmit('fish', pl);`);
    t.eq('池裡沒魚：不拋竿', await ev(`return pl.sta;`), 'idle');
    t.check('musk 賣鏟子', await t.eval(d => d.DB.role('musk').inv.storage.items.some(i => (i.id ?? i) === 'shovel')), '');

    // ---- 蓋橋 ----（第 0 列：水 1～4；玩家在下面一列）
    await ev(`const p = cell(1, 0).pool; ['raw_fish', 'raw_fish', 'fish_carp'].forEach(i => p.add(i)); p.update(); stand(2, 1);`);
    t.eq('沒木板不能蓋', await ev(`return await cell(2, 0).bridge(pl);`), false);
    await t.give('plank', 2);
    t.eq('蓋橋：扣 1 片木板', [await ev(`return await cell(2, 0).bridge(pl);`), await has(t, 'plank')].join(), 'true,1');
    t.eq('橋下還是同一池、魚沒少、還在倒數', await ev(`return sum() + ' ' + Object.keys(cell(1, 0).pool.due()).join();`), '3/4 raw_fish');
    t.eq('橋走得過去、旁邊的水不行、不能當空地', await ev(`return [map.isStandable(at(2, 0)), map.isStandable(at(1, 0)), pl.canDig(at(2, 0)), pl.canTill(at(2, 0))].join();`), 'true,false,false,false');
    const shown = `const acts = c => Object.keys(c._acts).filter(k => c._acts[k] !== d.GM.HIDE).sort().join();`;
    t.eq('橋的動作只有拆橋、觀察；左鍵＝走上去', await ev(`${shown} const c = cell(2, 0); return [acts(c), c.act, c.walkOver].join('|');`), 'observe,unbridge||true');
    t.eq('水格有蓋橋、沒有拆橋', await ev(`${shown} return acts(cell(1, 0));`), 'bridge,bury,fill,fish,observe,stock');
    await ev(`const p = at(2, 0), ptr = {worldX:p.x, worldY:p.y, x:400, y:300, leftButtonDown:() => true, rightButtonDown:() => false, middleButtonDown:() => false};
        gs._ent = cell(2, 0); gs.onPointerMove(ptr); gs.onPointerDown(ptr); gs._ent = null;`);
    await t.waitFor(d => {
        const map = d.game.scene.getScene('GameScene').map, [x, y] = window.__o;
        return d.GM.player.sta === 'idle' && map.worldToTile(d.GM.player.x, d.GM.player.y).join() === [x + 2, y].join();
    }, {what:'左鍵點橋走上去'});
    t.ok('左鍵點橋：走到橋上');
    t.eq('橋上有人不能拆', await ev(`return await cell(2, 0).unbridge(pl);`), false);
    t.eq('有橋不能填', await ev(`return await cell(2, 0).bury(pl);`), false);
    t.eq('站在橋上就搆得到下一格水', await ev(`const on = map.worldToTile(pl.x, pl.y).join(); pl.removeWeight();
        const ok = cell(3, 0).getPts(pl).some(p => map.worldToTile(p.x, p.y).join() === on); pl.addWeight(); return ok;`), true);
    await ev(`await cell(1, 0).aEmit('fish', pl);`);
    t.eq('不能拋竿在橋上、旁邊的水可以', await ev(`const r = pl.aimPick(at(2, 0)); const q = pl.aimPick(at(1, 0));
        for(let i = 0; i < 60 && pl.sta !== 'busy'; i++) {await wait(50);} pl.stopBusy('cancel'); return [r, q].join();`), 'false,true');
    await sleep(2500);
    t.check('魚還在水裡（含橋下）', await ev(`const c = cell(1, 0); return c.fishShadows.length === 3 && c.fishShadows.every(s => c.inWater(s));`), '');

    await t.gotoMap('m_00_00/house-02');
    await t.gotoMap('m/m_00_00');
    t.eq('離開再回來：橋還在、走得過去', await ev(`return [cell(2, 0).walkOver, map.isStandable(at(2, 0)), sum()].join();`), 'true,true,3/4');
    await ev(`stand(2, 1);`);
    t.eq('拆橋：木板還來、又變回水', [await ev(`return await cell(2, 0).unbridge(pl);`), await has(t, 'plank'), await ev(`return [map.isStandable(at(2, 0)), cell(2, 0).walkOver, sum()].join();`)].join(), 'true,2,false,false,3/4');
});
