// 開墾／剷平（com_till.js、com_level.js、usage tilled、tileset till）：右鍵空地選單、鋤頭、開出田、存讀、剷平（有作物先問）；node scripts/test/till.mjs
import {run} from './harness.mjs'

const has = (t, id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + i.count, 0), id);
// 玩家附近第一個能開墾的格子中心（照距離）
const findTill = t => t.eval(d => {
    const p = d.GM.player, map = d.game.scene.getScene('GameScene').map;
    const [px, py] = map.worldToTile(p.x, p.y);
    const cells = [];
    for(let dy = -8; dy <= 8; dy++) for(let dx = -8; dx <= 8; dx++) cells.push([dx, dy]);
    cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for(const [dx, dy] of cells)
    {
        const pt = map.tileToWorld(px + dx, py + dy);
        if(map.canTill(pt)) {return pt;}
    }
    return null;
});
const tilled = t => t.eval(d => d.objs().filter(g => g.usage === 'tilled').map(g => `${g.x},${g.y}`));
// 右鍵空地：回傳選單有沒有開、開著的按鈕
const rightClick = (t, pt) => t.eval((d, pt) => {
    const gs = d.game.scene.getScene('GameScene'), cam = gs.cameras.main;
    const opt = d.Ui.get(d.UI.TAG.OPTION);
    opt.close?.();
    gs._ent = null;
    gs.groundOption({worldX:pt.x, worldY:pt.y, x:pt.x - cam.worldView.x, y:pt.y - cam.worldView.y});
    const btns = Object.entries(opt._items).filter(([, b]) => b.visible).map(([k]) => k);
    return {open:!!opt.visible, btns:btns.join(), spot:opt.ent?.constructor?.name};
}, pt);
const plot = (t, fn, ...args) => t.eval((d, src, ...a) => (0, eval)(src)(d, window.__till, ...a), fn.toString(), ...args);

run('開墾', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x05');

    t.check('tileset 的 till 屬性有讀進來（村子有可開墾的格子）', await t.eval(d => d.game.scene.getScene('GameScene').map.tillGrid.some(r => r.some(Boolean))), '');
    const pt = await findTill(t);
    t.check('玩家附近找得到能開墾的格子', !!pt, '');
    if(!pt) {return;}

    t.eq('沒鋤頭：canTill false', await t.eval((d, pt) => d.GM.player.canTill(pt), pt), false);
    t.eq('沒鋤頭：右鍵空地不跳選單', (await rightClick(t, pt)).open, false);
    t.eq('沒鋤頭：till 失敗', await t.eval(async (d, pt) => await d.GM.player.till(pt), pt), false);

    await t.give('hoe', 1);
    t.eq('有鋤頭（包包）：canTill true', await t.eval((d, pt) => d.GM.player.canTill(pt), pt), true);
    const rc = await rightClick(t, pt);
    t.eq('右鍵空地：跳選單、只有開墾、目標是 Spot', `${rc.open}|${rc.btns}|${rc.spot}`, 'true|till|Spot');

    const wall = await t.eval(d => {
        const map = d.game.scene.getScene('GameScene').map;
        for(let ty = 0; ty < map.tillGrid.length; ty++)
            for(let tx = 0; tx < map.tillGrid[ty].length; tx++)
                if(!map.tillGrid[ty][tx]) {return map.tileToWorld(tx, ty);}
        return null;
    });
    t.eq('不能鋤的格子（最上層沒 till）：不跳選單', (await rightClick(t, wall)).open, false);
    await t.eval(d => d.Ui.get(d.UI.TAG.OPTION).close());

    // 走 Spot：玩家走到旁邊後 aEmit(till)
    const n0 = (await tilled(t)).length;
    await t.eval(async (d, pt) => {
        const gs = d.game.scene.getScene('GameScene');
        const Spot = d.Ui.get(d.UI.TAG.OPTION).ent?.constructor;
        await new Spot(gs, pt).aEmit(d.GM.TILL, d.GM.player);
    }, pt);
    const list = await tilled(t);
    t.eq('開墾：多一格田', list.length, n0 + 1);
    const info = await t.eval((d, pt) => {
        const f = d.objs().find(g => g.usage === 'tilled' && g.x === pt.x && g.y === pt.y - 16);
        window.__till = f;
        const map = d.game.scene.getScene('GameScene').map;
        return f && [f.objType, f.bb.prefab, f.caps.join(), Object.keys(f._acts).filter(k => f._acts[k] === d.GM.EN).sort().join(), map.canTill(pt), map.getWeight(pt)];
    }, pt);
    t.check('田在格子上緣中間（錨點）', !!info, '');
    if(!info) {return;}
    t.eq('田：type tilled、prefab field-tilled、能力 farm＋level', info.slice(0, 3).join('|'), 'tilled|field-tilled|farm,level');
    t.eq('田的動作：剷平、觀察、播種', info[3], 'level,observe,sow');
    t.eq('開了以後這格不能再開', info[4], false);
    t.check('田可以走（weight 不是牆）', info[5] > 1 && info[5] < 1000, String(info[5]));
    t.check('站在田上的角色排在田前面（depth 比田大）', await t.eval((d, pt) => {
        const p = d.GM.player, f = window.__till, x0 = p.x, y0 = p.y;
        p.x = pt.x; p.y = pt.y; p.updateDepth();
        const ok = p.depth > f.depth;
        p.x = x0; p.y = y0; p.updateDepth();
        return ok;
    }, pt), '');
    t.eq('鋤頭還在（不消耗）', await has(t, 'hoe'), 1);
    const lr = (pts, c) => pts.length > 0 && pts.every(q => q.y === c.y && Math.abs(q.x - c.x) === 32);
    t.eq('田只站左右施作（side lr）', await t.eval((d, pt) => {
        const f = window.__till, pts = f.getPts(d.GM.player);
        return `${f.side}|${pts.length > 0 && pts.every(q => q.y === pt.y && Math.abs(q.x - pt.x) === 32)}`;
    }, pt), 'lr|true');
    const pt2 = await findTill(t);
    t.check('開墾的 Spot 只站左右', await t.eval((d, pt, src) => {
        const Spot = d.Ui.get(d.UI.TAG.OPTION).ent?.constructor;
        return (0, eval)(src)(new Spot(d.game.scene.getScene('GameScene'), pt).getPts(d.GM.player), pt);
    }, pt2, lr.toString()), '');
    const sides = await t.eval((d, pt) => {
        const map = d.game.scene.getScene('GameScene').map, p = d.GM.player;
        const [tx, ty] = map.worldToTile(pt.x, pt.y);
        const L = map.tileToWorld(tx - 1, ty), R = map.tileToWorld(tx + 1, ty);
        const w = [map.getWeight(L), map.getWeight(R)];
        const x0 = p.x, y0 = p.y;
        map.setWeight(L, 0); map.setWeight(R, 0);
        const walls = p.canTill(pt);
        map.setWeight(L, w[0]);
        p.removeWeight(); p.x = L.x; p.y = L.y; p.addWeight();
        const onLeft = p.canTill(pt);
        p.removeWeight(); p.x = x0; p.y = y0; p.addWeight();
        map.setWeight(R, w[1]);
        return [walls, onLeft].join();
    }, pt2);
    t.eq('左右都是牆：不能開墾；玩家站左邊、右邊是牆：可以（不算角色）', sides, 'false,true');
    t.eq('存檔：runtime 寫 prefab（沒有 id）', await plot(t, (d, o) => {
        const r = d.Record.game.scenes['m_04x05']?.runtime ?? (d.Record.game.scenes['m/m_04x05']?.runtime);
        return JSON.stringify({type:o.objType, prefab:o._rtPrefab, id:o._rtId});
    }), '{"type":"tilled","prefab":"field-tilled"}');

    // 種東西、離開再回來
    await t.give('seed_carrot', 1);
    await plot(t, (d, o) => o.sow(d.GM.player, 'seed_carrot'));
    await t.gotoMap('m_04x05/house-02');
    await t.gotoMap('m/m_04x05');
    const back = await t.eval((d, pt) => {
        const f = d.objs().find(g => g.usage === 'tilled' && g.x === pt.x && g.y === pt.y - 16);
        window.__till = f;
        return f ? `${f.bb.prefab}:${f.farm?.seed}:${f.caps.join()}` : null;
    }, pt);
    t.eq('離開地圖再回來：田＋作物都還在', back, 'field-tilled:seed_carrot:farm,level');

    // 剷平：有作物先問
    const ask = await plot(t, async (d, o) => {
        const conf = d.Ui.get(d.UI.TAG.CONFIRM);
        const p = o.level(d.GM.player);
        await new Promise(r => setTimeout(r, 50));
        const shown = [conf.visible, conf._msg.text];
        conf.cancel();
        return [...shown, await p, !!o.scene];
    });
    t.eq('有作物：跳確認（寫作物名）', `${ask[0]}|${ask[1]}`, 'true|田裡的 蘿蔔 會一起剷掉，確定嗎？');
    t.eq('取消：田還在', `${ask[2]}|${ask[3]}`, 'false|true');

    // 沒鋤頭剷不了
    await t.eval(d => d.GM.player.consumeItem({id:'hoe', count:1}));
    const noHoe = await plot(t, async (d, o) => {
        const conf = d.Ui.get(d.UI.TAG.CONFIRM);
        const p = o.level(d.GM.player);
        await new Promise(r => setTimeout(r, 50));
        const shown = conf.visible;
        conf.close();
        return [await p, !!o.scene, shown];
    });
    t.eq('沒鋤頭：不問、剷不了', noHoe.join(), 'false,true,false');

    await t.give('hoe', 1);
    const ok = await plot(t, async (d, o) => {
        const conf = d.Ui.get(d.UI.TAG.CONFIRM);
        const p = o.level(d.GM.player);
        await new Promise(r => setTimeout(r, 50));
        conf.confirm();
        return [await p, !!o.scene];
    });
    t.eq('確定：剷平、田不見了', ok.join(), 'true,false');
    t.eq('剷平後這格又能開', await t.eval((d, pt) => d.GM.player.canTill(pt), pt), true);
    t.eq('剷平後田的數量回到原本', (await tilled(t)).length, n0);

    // 空田剷平不問
    await t.eval(async (d, pt) => {await d.GM.player.till(pt);}, pt);
    const quiet = await t.eval(async (d, pt) => {
        const f = d.objs().find(g => g.usage === 'tilled' && g.x === pt.x && g.y === pt.y - 16);
        const r = await f.level(d.GM.player);
        return [r, d.Ui.get(d.UI.TAG.CONFIRM).visible];
    }, pt);
    t.eq('空田：不問直接剷', quiet.join(), 'true,false');
    await t.gotoMap('m_04x05/house-02');
    await t.gotoMap('m/m_04x05');
    t.eq('剷掉的田不會在存檔裡復活', (await tilled(t)).length, n0);

    // 村子 Tiled 的田不能剷
    t.eq('村子的田（plot）沒有剷平', await t.eval(d => {
        const f = d.objs().find(g => g.usage === 'plot');
        return f ? String(f._acts[d.GM.LEVEL]) : 'none';
    }), 'undefined');

    t.check('musk 賣鋤頭', await t.eval(d => d.DB.role('musk').inv.storage.items.some(i => (i.id ?? i) === 'hoe')), '');
    t.eq('除錯 till 指令有註冊', await t.eval(d => typeof d.GM.player.till), 'function');
});
