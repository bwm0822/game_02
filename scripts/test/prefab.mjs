// prefab（docs/prefab.md）：ItemView 照 prefab.json 建零件、錨點／占地方塊、狀態切換（png／粒子／光源）、存讀檔
import {run} from './harness.mjs'

run('prefab', async t => {
    await t.newGame();

    const r = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        d.DB._particleDB.t_p100 = {img: 'p-dot', mode: 'stream', frequency: 100, lifespan: 300};
        d.DB._prefabDB.t_forge = {
            look: 'off',
            thumb: {x: -20, y: -40, w: 40, h: 40},
            grid: {x: -16, y: -16, w: 32, h: 16},
            parts: [
                {img: 'Barrel'},
                {img: 'Crate', y: -20, look: 'on', fx: 'stun', depth: 1},
                {img: 'Crate', y: -20, look: 'off', sx: 0.5, sy: 0.5},
                {particle: 'campfire', y: -30, look: 'on'},
                {light: {r: 100, color: '#ff8800', flicker: {xy: 4}}, y: -16, look: 'on'},
                {particle: 't_p100', y: -10, look: 'on'},
                {def: {img: 'p-dot', mode: 'stream', frequency: 50}, look: 'on'},
                {img: 'Crate', off: true},
                {particle: 't_p100', off: true},
            ],
        };
        const p = d.GM.player;
        const make = () => {
            const go = new Fixture(gs, p.x + 96, p.y);
            go.uid = 987654;
            go.bb.prefab = 't_forge';
            go.init_prefab();
            return go;
        };
        const vis = go => go.view._shape.list.map(h => h.visible);
        const nLights = () => gs.lights.lights.length;
        const L0 = nLights();

        const go = make();
        const out = {};
        out.anchorY = go.y - p.y;
        out.wid = [go.view.wid, go.view.hei];
        out.rect = go.view.rect;
        out.grid = go.view._grid;
        out.posG = [go.posG.x - go.x, go.posG.y - go.y];
        out.zone = go.view.zoneBox ?? null;
        out.count = go.view._shape.list.length;
        out.off = vis(go);
        out.offLights = nLights() - L0;
        out.offEm = go.view._parts.filter(e => e.em).length;
        out.look0 = go.getLook();

        go.setLook('on');
        out.on = vis(go);
        out.onLights = nLights() - L0;
        out.onEm = go.view._parts.filter(e => e.em).length;
        out.defEm = (() => {const e = go.view._parts.find(e => e.p.particle === 't_p100'); return [!!e?.em, e?.em?.frequency ?? e?.em?.emitter?.frequency ?? null];})();
        out.oldDef = go.view._parts.some(e => e.p.def);
        out.offPart = go.view._parts.some(e => e.p.off);
        const {defaultImgs} = await import('/src/core/prefab.js');
        out.offGhost = defaultImgs({...d.DB._prefabDB.t_forge, look: 'off'}).some(p => p.off);
        out.lightPos = (() => {const l = go.view._parts.find(e => e.light).light; return [l.x - go.x, l.y - go.y];})();
        out.lightFlicker = (() => {const f = go.view._parts.find(e => e.light).light.flicker; return f && [f.i, f.r, f.xy, f.hz];})();

        go.save();
        out.saved = d.Record.getByUid(gs._data.map, 987654);
        go.emit('remove');
        out.afterRemoveLights = nLights() - L0;
        d.Record.game.scenes[gs._data.map].prefab[987654] = {look: 'on'};
        const go2 = make();
        out.reload = vis(go2);
        out.reloadLights = nLights() - L0;
        go2.setLook('nope');
        out.ending = vis(go2);
        await new Promise(res => setTimeout(res, 600));
        out.bad = vis(go2);
        out.badLights = nLights() - L0;
        go2.emit('remove');
        delete d.Record.game.scenes[gs._data.map].prefab[987654];
        delete d.DB._prefabDB.t_forge;
        delete d.DB._particleDB.t_p100;
        return out;
    });

    t.eq('錨點＝縮圖中心往下 20（thumb.y＋h/2）', r.anchorY, 20);
    t.eq('view 大小＝縮圖', JSON.stringify(r.wid), '[40,40]');
    t.eq('圖的範圍＝縮圖外框（相對錨點）', JSON.stringify(r.rect), '{"x":-20,"y":-40,"w":40,"h":40}');
    t.eq('grid 方塊相對錨點（中心＋寬高）', JSON.stringify([r.grid.x, r.grid.y, r.grid.w, r.grid.h]), '[0,-8,32,16]');
    t.eq('posG＝錨點＋grid 中心', JSON.stringify(r.posG), '[0,-8]');
    t.eq('沒寫 zone＝沒有', r.zone, null);
    t.eq('三張 png 零件', r.count, 3);
    t.eq('預設 look＝off', r.look0, 'off');
    t.eq('off：底座＋小箱子，火焰藏', JSON.stringify(r.off), '[true,true,false]');
    t.check('off：沒光源、沒粒子', r.offLights === 0 && r.offEm === 0, JSON.stringify(r));
    t.eq('on：底座＋火焰，小箱子藏', JSON.stringify(r.on), '[true,false,true]');
    t.check('on：一盞光、兩個粒子（都參照 particle.json）', r.onLights === 1 && r.onEm === 2, JSON.stringify(r));
    t.eq('粒子零件照 particle.json 那筆噴（frequency 100）', JSON.stringify(r.defEm), JSON.stringify([true, 100]));
    t.eq('零件自己的 {def} 已不支援：不建、不噴', r.oldDef, false);
    t.eq('停用的零件（off）：不建（png、粒子都是）', r.offPart, false);
    t.eq('停用的 png：不算進縮圖／ghost（defaultImgs）', r.offGhost, false);
    t.eq('光源在錨點＋(0,-16)', JSON.stringify(r.lightPos), '[0,-16]');
    t.eq('光源零件的擾動：沒寫的用預設', JSON.stringify(r.lightFlicker), '[0.3,0.1,4,8]');
    t.eq('存檔記 look', JSON.stringify(r.saved), '{"look":"on"}');
    t.eq('移除後光源拿掉', r.afterRemoveLights, 0);
    t.eq('讀檔還原 on', JSON.stringify(r.reload), '[true,false,true]');
    t.eq('讀檔 on 有光', r.reloadLights, 1);
    t.eq('切走時火焰先播 fx 的 end（還看得到）', JSON.stringify(r.ending), '[true,false,true]');
    t.eq('不存在的狀態：end 播完只剩沒寫 look 的', JSON.stringify(r.bad), '[true,false,false]');
    t.eq('不存在的狀態：光源關掉', r.badLights, 0);

    // 粒子零件的前後：local 放進 _shape 照零件 depth 跟 png 排（切 look 才出現的也一樣、不管 def.depth）；world 跟著 root depth
    const z = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        const pd = {img: 'p-dot', mode: 'stream', frequency: 100, lifespan: 300};
        Object.assign(d.DB._particleDB, {t_lu: {...pd, local: true, depth: 'under'}, t_l: {...pd, local: true}, t_w: pd, t_wu: {...pd, depth: 'under'}});
        d.DB._prefabDB.t_layer = {
            look: 'off',
            parts: [
                {img: 'Crate', depth: 2},
                {particle: 't_lu', depth: 1},
                {img: 'Barrel'},
                {particle: 't_l', depth: 1.5, look: 'on'},
                {particle: 't_w'},
                {particle: 't_wu'},
            ],
        };
        const p = d.GM.player;
        const go = new Fixture(gs, p.x + 96, p.y);
        go.uid = 987658;
        go.bb.prefab = 't_layer';
        go.init_prefab();
        const v = go.view;
        const order = () => v._shape.list.map(o => o.type === 'ParticleEmitter' ? `p${v._parts.find(e => e.em?.emitter === o)?.i}` : `i${v._parts.find(e => e.holder === o)?.i}`).join(',');
        const out = {};
        out.off = order();
        go.setLook('on');
        out.on = order();
        await new Promise(res => setTimeout(res, 50));
        const w = i => v._parts.find(e => e.i === i).em.emitter;
        out.world = [w(4).parentContainer ? 'in' : 'out', w(4).depth - go.depth, w(5).depth - go.depth];
        go.emit('remove');
        delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[987658];
        delete d.DB._prefabDB.t_layer;
        for (const k of ['t_lu', 't_l', 't_w', 't_wu']) delete d.DB._particleDB[k];
        return out;
    });
    t.eq('local 粒子照零件 depth 插在 png 中間（不管 def 的 under）', z.off, 'i2,p1,i0');
    t.eq('切 look 才出現的 local 粒子也照 depth 排', z.on, 'i2,p1,p3,i0');
    t.eq('world 粒子：不進 _shape、最上層＝root+0.5、under＝root−0.5', JSON.stringify(z.world), '["out",0.5,-0.5]');

    // acts／defAct／動態選單按鈕／燈交給 prefab
    const a = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        const Lamp = Fixture.of('lamp');
        const {default: UiOption} = await import('/src/ui/uioption.js');
        d.DB._prefabDB.t_brazier = {
            look: 'off', acts: {t_fan: 'on', t_douse: 'off'}, defAct: 't_fan', zone: {x: -16, y: -32, w: 32, h: 32},
            parts: [{img: 'Barrel'}, {light: {r: 80}, look: 'on'}],
        };
        d.DB._prefabDB.t_nozone = {acts: {t_fan: 'on'}, parts: [{img: 'Barrel'}]};
        d.DB._prefabDB.t_lamp = {
            look: 'off', acts: {turn_on: 'on', turn_off: 'off'},
            parts: [{img: 'Barrel'}, {light: {r: 80}, look: 'on'}],
        };
        const p = d.GM.player;
        const nLights = () => gs.lights.lights.length;
        const L0 = nLights();
        const out = {};

        const go = new Fixture(gs, p.x + 96, p.y);
        go.uid = 987655;
        go.bb.prefab = 't_brazier';
        go.bb.interactive = true;
        go.init_prefab();
        const acts = () => Object.fromEntries(Object.entries(go.acts).map(([k, v]) => [k, v === d.GM.EN ? 'en' : v === d.GM.HIDE ? 'hide' : v]));
        out.interactive = !!go.view._zone;
        out.zone = go.view.zoneBox;
        const nz = new Fixture(gs, p.x + 128, p.y);
        nz.uid = 987657;
        nz.bb.prefab = 't_nozone';
        nz.init_prefab();
        out.noZone = [nz.view.interactive, nz.view._zone ?? null];
        nz.emit('remove');
        out.acts0 = acts();
        out.def0 = go.act;
        await go.aEmit('t_fan', p);
        out.look1 = go.getLook();
        out.acts1 = acts();
        out.def1 = go.act ?? null;
        out.lights1 = nLights() - L0;

        UiOption.show(0, 0, go.acts, go);
        const it = UiOption.instance._items;
        out.btn = {douse: !!it.t_douse?.visible, fan: it.t_fan ? it.t_fan.visible : 'none'};
        UiOption.instance.close();
        go.emit('remove');

        const lamp = new Lamp(gs, p.x + 160, p.y);
        lamp.uid = 987656;
        lamp.bb.prefab = 't_lamp';
        lamp.bb.lit = true;
        lamp.init_prefab();
        out.lampLights0 = nLights() - L0;
        out.lampActs0 = Object.fromEntries(Object.entries(lamp.acts));
        await lamp.aEmit('turn_on', p);
        out.lampLights1 = nLights() - L0;
        out.lampLook = lamp.getLook();
        lamp.emit('remove');

        for (const id of [987655, 987656, 987657]) delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[id];
        delete d.DB._prefabDB.t_brazier;
        delete d.DB._prefabDB.t_nozone;
        delete d.DB._prefabDB.t_lamp;
        return out;
    });
    t.check('class 設 bb.interactive 才可互動（有 zone）', a.interactive);
    t.eq('zone 照 prefab 寫的（相對錨點）', JSON.stringify(a.zone), '{"x":-16,"y":-32,"w":32,"h":32}');
    t.eq('有 acts 不會自動可互動（沒有 zone）', JSON.stringify(a.noZone), '[false,null]');
    t.eq('off：只出 t_fan', JSON.stringify(a.acts0), '{"t_fan":"en","t_douse":"hide"}');
    t.eq('左鍵＝defAct', a.def0, 't_fan');
    t.eq('觸發 t_fan → on', a.look1, 'on');
    t.eq('on：t_fan 藏、t_douse 出', JSON.stringify(a.acts1), '{"t_fan":"hide","t_douse":"en"}');
    t.eq('defAct 藏起來時左鍵沒有預設（acts 不進 ORDER）', a.def1, null);
    t.eq('on：光源亮', a.lights1, 1);
    t.check('選單：動態建 t_douse 按鈕並顯示、藏著的 t_fan 不顯示（還沒用到就不建）', a.btn.douse === true && a.btn.fan !== true, JSON.stringify(a.btn));
    t.eq('燈有 prefab：com_lamp 不自己點燈（lit 被忽略）', a.lampLights0, 0);
    t.eq('燈有 prefab：開關照 prefab 的 acts', a.lampActs0.turn_on !== undefined && a.lampActs0.turn_off !== undefined, true);
    t.eq('燈 turn_on → prefab on、只有一盞光', `${a.lampLook}/${a.lampLights1}`, 'on/1');

    // hover／瞄準外框：沒 png＝zone 方框；png 都沒標 outline＝所有 png 疊複本；有標＝只描標了的那幾片
    const o = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        const zone = {x: -16, y: -32, w: 32, h: 32};
        Object.assign(d.DB._prefabDB, {
            t_ol_all: {lab: 'a', zone, parts: [{img: 'Barrel'}, {img: 'Crate', y: -20}]},
            t_ol_door: {lab: 'b', zone, look: 'closed', parts: [{img: 'Barrel'}, {img: 'Crate', y: -20, outline: true, look: 'closed'}, {img: 'Crate', y: -40, outline: true, look: 'open'}]},
            t_ol_none: {lab: 'c', zone, parts: [{light: {r: 60}}]},
        });
        const p = d.GM.player;
        const has = x => !!x?.postPipelines?.length;
        const make = (id, uid) => {const go = new Fixture(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = id; go.bb.interactive = true; go.init_prefab(); return go;};
        const state = v => ({shape: has(v._shape), parts: v._parts.filter(e => e.holder).map(e => has(e.holder)), rect: !!v._rect?.visible,
                             ring: v._ring ? {has: has(v._ring.layer), vis: v._ring.layer.list.map(c => c.visible), top: v.list.indexOf(v._ring.layer) > v.list.indexOf(v._shape)} : null});
        const out = {};
        for (const [id, uid] of [['t_ol_all', 987660], ['t_ol_door', 987661], ['t_ol_none', 987662]])
        {
            const go = make(id, uid), v = go.view;
            v._setOutline(true);
            const on = state(v);
            v._setOutline(false);
            const off = state(v);
            v._setTargeted(true);
            const tg = state(v);
            v._setTargeted(false);
            out[id] = {on, off, tg};
            if (id === 't_ol_door')
            {
                v._setOutline(true);
                go.setLook('open');
                await new Promise(r => setTimeout(r, 100));
                out[id].open = state(v).ring?.vis;
                v._setOutline(false);
            }
            go.emit('remove');
            out[id].rectGone = !v._rect;
            delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[uid];
            delete d.DB._prefabDB[id];
        }
        return out;
    });
    const S = (shape, parts, rect, ring = null) => JSON.stringify({shape, parts, rect, ring});
    const ring = vis => ({has: true, vis, top: true});
    t.eq('都沒標 outline：原圖不掛(遮擋挖洞的遮罩會被吃掉)，疊所有 png 的複本', JSON.stringify(o.t_ol_all.on), S(false, [false, false], false, ring([true, true])));
    t.eq('有標 outline：原圖不掛，最上層疊標了的複本（藏著的狀態複本也藏）', JSON.stringify(o.t_ol_door.on), S(false, [false, false, false], false, ring([true, false])));
    t.eq('有標 outline：瞄準紅框同一套', JSON.stringify(o.t_ol_door.tg), S(false, [false, false, false], false, ring([true, false])));
    t.eq('hover 中切 look：複本跟著顯示／藏', JSON.stringify(o.t_ol_door.open), '[false,true]');
    t.eq('hover 結束：複本層拿掉', JSON.stringify(o.t_ol_door.off), S(false, [false, false, false], false));
    t.eq('沒 png：hover 畫 zone 方框', JSON.stringify(o.t_ol_none.on), S(false, [], true));
    t.eq('沒 png：hover 結束方框藏', JSON.stringify(o.t_ol_none.off), S(false, [], false));
    t.check('沒 png：移除時方框一起清掉', o.t_ol_none.rectGone, JSON.stringify(o.t_ol_none));

    // hoverPoly：優先於 png／方框，畫在最上層的 Graphics（錨點位置），瞄準同一個、hover:"fill" 才填色，移除清掉
    const hp = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        const zone = {x: -16, y: -32, w: 32, h: 32}, hoverPoly = [[-10, -30], [10, -30], [10, 0], [-10, 0]];
        Object.assign(d.DB._prefabDB, {
            t_hp: {lab: 'a', zone, hoverPoly, parts: [{img: 'Barrel', outline: true}]},
            t_hp_fill: {lab: 'b', zone, hoverPoly, hover: 'fill', parts: [{light: {r: 60}}]},
        });
        const p = d.GM.player, has = x => !!x?.postPipelines?.length;
        const out = {};
        for (const [id, uid] of [['t_hp', 987670], ['t_hp_fill', 987671]])
        {
            const go = new Fixture(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = id; go.init_prefab();
            const v = go.view;
            v._setOutline(true);
            const g = v._poly;
            out[id] = {on: [!!g?.visible, g?.depth === Infinity, g?.x === v.anchor.x && g?.y === v.anchor.y, has(v._shape), !!v._ring, !!v._rect?.visible],
                       cmds: g.commandBuffer.length};
            v._setOutline(false);
            out[id].off = !!v._poly?.visible;
            v._setTargeted(true);
            out[id].tg = !!v._poly?.visible;
            v._setTargeted(false);
            go.emit('remove');
            out[id].gone = !v._poly && !g.active;
            delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[uid];
            delete d.DB._prefabDB[id];
        }
        return out;
    });
    t.eq('hoverPoly：hover 畫多邊形（最上層、錨點位置），不描 png／不畫方框', JSON.stringify(hp.t_hp.on), JSON.stringify([true, true, true, false, false, false]));
    t.check('hoverPoly：hover:"fill" 多填色指令', hp.t_hp_fill.cmds > hp.t_hp.cmds, JSON.stringify([hp.t_hp.cmds, hp.t_hp_fill.cmds]));
    // weight −1：加在 tile 的 weight 上，一般地面（1）→ 0＝牆（A* 的 isWall），拿掉恢復
    const wn = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map;
        const {default: Fixture} = await import('/src/items/fixture.js');
        d.DB._prefabDB.t_wall = {grid: {x: -16, y: -32, w: 32, h: 32}, weight: -1, parts: [{img: 'Barrel'}]};
        const p = d.GM.player;
        // 找一格一般地面（weight 1、沒東西）
        const [px, py] = map.worldToTile(p.x, p.y);
        let at = null;
        for (let r = 2; r < 8 && !at; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]])
            if (map.getWeightByTile(px + dx, py + dy) === 1) {at = [px + dx, py + dy]; break;}
        const c = map.tileToWorld(...at);
        // uid 不是 −1＝Tiled 物件：位置＝縮圖中心（預設 32×32 在錨點上方）→ 錨點往下 16，grid 中心剛好在 c
        const go = new Fixture(gs, c.x, c.y); go.uid = 987680; go.bb.prefab = 't_wall'; go.init_prefab();
        const on = [map.getWeightByTile(...at), map.graph.grid[at[1]][at[0]].isWall()];
        go.emit('remove');
        const off = map.getWeightByTile(...at);
        delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[987680];
        delete d.DB._prefabDB.t_wall;
        return {on, off};
    });
    t.eq('weight −1：一般地面那格變 0＝牆、拿掉恢復 1', JSON.stringify(wn), JSON.stringify({on: [0, true], off: 1}));
    t.eq('hoverPoly：hover 結束藏、瞄準也畫、移除清掉', JSON.stringify([hp.t_hp.off, hp.t_hp.tg, hp.t_hp.gone, hp.t_hp_fill.gone]), '[false,true,true,true]');

    // 放置道具（item.json 的 bb.prefab）：位置＝錨點、ghost 用零件、存檔重建不漂移、狀態跟著存
    const p = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const {default: Fixture} = await import('/src/items/fixture.js');
        const Pot = Fixture.of('pot');
        d.DB._prefabDB.t_pot = {usage: 'pot', look: 'off', acts: {turn_on: 'on'}, thumb: {x: -20, y: -40, w: 40, h: 40},
                                parts: [{img: 'Barrel'}, {img: 'Crate', y: -20, look: 'on'}, {light: {r: 60}, look: 'on'}]};
        d.DB._itemDB.t_potitem = {...d.DB.item('pot'), bb: {prefab: 't_pot'}};
        const pl = d.GM.player, out = {};
        const [tx, ty] = gs.map.worldToTile(pl.x, pl.y);
        const cell = gs.map.tileToWorld(tx + 1, ty);
        // 放置模式：ghost＝預設狀態的 png（Barrel 一張）、位置在格子底邊中間
        const ent = {content: {id: 't_potitem'}, empty() {}};
        gs.enterPlaceMode(d.DB.item('t_potitem'), ent);
        gs.previewPlace({x: cell.x, y: cell.y});
        out.ghost = [gs._placeGhost.list.length, gs._placeGhost.x - cell.x, gs._placeGhost.y - cell.y];
        gs.exitPlaceMode();
        // runtime 生出來：root＝錨點
        const go = new Pot(gs, cell.x, cell.y + 16);
        go.init_runtime({id: 't_potitem'});
        out.pos = [go.x - cell.x, go.y - cell.y, go.getLook(), go.view._shape.list.length];
        await go.aEmit('turn_on', pl);
        // 存檔：runtime 陣列記錨點＋look；照存檔重建位置一樣（不會再挪一次）
        const rt = (d.Record.game.scenes[gs._data.map] ??= {}).runtime ??= [];
        const n0 = rt.length;
        go.save();
        const e = rt[n0];
        out.saved = [e.type, e.id, e.x - cell.x, e.y - cell.y, e.look];
        rt.splice(n0, 1);
        go.emit('remove');
        const go2 = new Pot(gs, e.x, e.y);
        go2.init_runtime(e);
        out.reload = [go2.x - cell.x, go2.y - cell.y, go2.getLook()];
        go2.emit('remove');
        delete d.DB._prefabDB.t_pot;
        delete d.DB._itemDB.t_potitem;
        return out;
    });
    t.eq('放置 ghost：預設狀態的 png 一張、位置在格子底邊中間', JSON.stringify(p.ghost), JSON.stringify([1, 0, 16]));
    t.eq('runtime 生出來：位置就是錨點、預設 off', JSON.stringify(p.pos), JSON.stringify([0, 16, 'off', 2]));
    t.eq('存檔：runtime 記錨點跟 look', JSON.stringify(p.saved), JSON.stringify(['pot', 't_potitem', 0, 16, 'on']));
    t.eq('照存檔重建：位置不漂移、狀態 on', JSON.stringify(p.reload), JSON.stringify([0, 16, 'on']));

    // Tiled 地圖 m/m_04x05 用 template 放的 forge（Tiled 存縮圖左下角 1408,1984 → 錨點＝底邊正中）
    // 18:00 馬斯克不在爐邊（上班時間他會點火）
    await t.eval(d => {Object.assign(d.TimeSystem.time, {h:18, m:0}); delete d.Record.game.schedule?.musk;});
    await t.gotoMap('m_04x05/house-01');
    await t.gotoMap('m/m_04x05');
    const m = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene');
        const gos = d.objs().filter(o => o.bb?.prefab === 'forge' || o.view?.prefab === 'forge');
        const go = gos[0];
        if (!go) return {n: 0, map: gs._data.map};
        const v = go.view;
        const pf = d.DB.prefab('forge');
        return {
            n: gos.length, uid: go.uid, pos: [go.x, go.y],
            pngs: v._shape.list.filter(o => o.type !== 'ParticleEmitter').length,
            ems: v._parts.filter(e => e.em).length,
            grid: v._grid && [v._grid.x, v._grid.y, v._grid.w, v._grid.h],
            zone: v.zoneBox ?? null,
            key: [v.key ?? null, v.frame ?? null],
            interactive: !!v._zone,
            pfEms: pf.parts.filter(p => p.particle &&(!p.look || p.look === (pf.look ?? null))).length,
            pfGrid: [pf.grid.x + pf.grid.w / 2, pf.grid.y + pf.grid.h / 2, pf.grid.w, pf.grid.h],
            tiles: JSON.stringify(gs.map.gridTiles(go.posG, go.gridBB)),
            tool: await (async () => {
                const nav = await import('/src/data/navgrid.js');
                const read = p => fetch(`/assets/${p}`).then(r => r.ok ? r.json() : null);
                const dm = await nav.loadMap('m/m_04x05', read);
                const o = dm.objs.find(o => o.props.prefab === 'forge');
                const {posG, grid} = nav.placeObject(o);
                return {posG: [posG.x - go.posG.x, posG.y - go.posG.y], grid: [grid.w, grid.h], tiles: JSON.stringify(gs.map.gridTiles(posG, grid))};
            })(),
        };
    });
    t.eq('m_04x05 有一個 forge', m.n, 1);
    t.eq('錨點＝Tiled 左下角＋(16,−16)（縮圖外框 x−16、下緣在錨點下方 16）', JSON.stringify(m.pos), '[1424,1968]');
    t.eq('只有前後片 2 張 png（沒多畫縮圖）', m.pngs, 2);
    t.eq('預設狀態該有的粒子在跑', m.ems, m.pfEms);
    t.eq('grid 照 prefab（中心相對錨點）', JSON.stringify(m.grid), JSON.stringify(m.pfGrid));
    t.eq('地圖沒列 prefabs.tsj 也換對 gid（縮圖 key）', JSON.stringify(m.key), '["prefab-forge",null]');
    t.eq('路網／工具（navgrid.placeObject）的佔格中心跟大小＝遊戲', JSON.stringify([m.tool.posG, m.tool.grid]), JSON.stringify([[0, 0], m.pfGrid.slice(2)]));
    t.eq('佔的格子跟遊戲一樣', m.tool.tiles, m.tiles);

    // forge.tj 是 Fixture＋prefab：kind／occlude／saveLook 都寫在 prefab.json；玩家不能操作（api 不進選單），開關走 op('use'/'unuse')，爐火不存檔
    const forge = 'd.objs().find(o => o.bb?.prefab === "forge")';
    const s = await t.eval(async (d, forge) => {
        const go = eval(forge);
        const {default: Fixture} = await import('/src/items/fixture.js');
        const ems = () => go.view._parts.filter(e => e.em).length;
        const pngs = () => go.view._shape.list.filter(o => o.type !== 'ParticleEmitter' && o.visible).length;
        const out = {};
        out.cls = go instanceof Fixture;
        out.kind = [go.kind, go.occludeType === d.GM.OCCLUDE.DEVICE];
        out.isBlock = go.view.isBlock;
        out.acts = Object.keys(go.acts);
        out.interactive = [!!go.view.interactive, !!go.view._zone];
        out.observe = [go.acts.observe === d.GM.EN, go.act ?? null, go.label, go.des];
        const {default: UiObserve} = await import('/src/ui/uiobserve.js');
        try {UiObserve.show(go); out.panel = !!UiObserve.instance?.visible; UiObserve.instance?.close();}
        catch (e) {out.panel = String(e);}
        out.dflt = [go.getLook(), d.DB.prefab('forge').look];
        out.ops0 = go.ops();
        out.bad = go.op('nope');
        go.op('unuse');
        if (go.getLook() !== 'on') {go.op('use'); await new Promise(r => setTimeout(r, 300));}
        out.look0 = go.getLook();
        out.ems0 = ems();
        out.pngs0 = pngs();
        out.ops1 = go.ops();
        go.op('unuse');
        await new Promise(r => setTimeout(r, 300));
        out.look1 = go.getLook();
        out.ems1 = ems();
        out.pngs1 = pngs();
        go.op('use');
        return out;
    }, forge);
    t.check('forge 建成 Fixture、isBlock', s.cls && s.isBlock, JSON.stringify(s));
    t.eq('prefab 的 kind 掛到 root、occlude:"device" 蓋掉 Fixture 的 solid', JSON.stringify(s.kind), '["forge",true]');
    t.eq('有 lab：不自動可 hover（Fixture 沒設 interactive）、右鍵只有觀察（api 不進選單）', JSON.stringify([s.acts, s.interactive]), '[["observe"],[false,false]]');
    t.eq('觀察：左鍵不預設觀察、名字／說明＝prefab 的 lab/des', JSON.stringify(s.observe), JSON.stringify([true, null, '鍛造爐', '燒得通紅的爐子，鐵匠用來加熱、鍛打金屬。']));
    t.eq('觀察面板：物件（沒有 total）只顯示名字＋說明、不噴錯', s.panel, true);
    t.eq('一開始＝prefab 的預設狀態 off', JSON.stringify(s.dflt), '["off","off"]');
    t.eq('ops()：off 時只有 use', JSON.stringify(s.ops0), '["use"]');
    t.eq('op() 不存在的 id 回 false', s.bad, false);
    t.eq('on：png＋2 個粒子', JSON.stringify([s.look0, s.pngs0, s.ems0]), '["on",2,2]');
    t.eq('ops()：on 時只有 unuse', JSON.stringify(s.ops1), '["unuse"]');
    t.eq('熄火 → off：png 還在、粒子停', JSON.stringify([s.look1, s.pngs1, s.ems1]), '["off",2,0]');

    await t.gotoMap('m_04x05/house-01');
    await t.gotoMap('m/m_04x05');
    const s2 = await t.eval((d, forge) => {
        const go = eval(forge);
        return {look: go.getLook(), ems: go.view._parts.filter(e => e.em).length};
    }, forge);
    t.eq('點著離開再回來：爐火不存檔、回到 off', JSON.stringify([s2.look, s2.ems]), '["off",0]');

    // hover 著點火：外框（postFX）合成時沿用最後畫的 ADD 火星會整塊變白（src/core/postfxblend.js）
    const w = await t.eval(async (d, forge) => {
        const go = eval(forge), v = go.view;
        const gs = d.game.scene.getScene('GameScene'), cam = gs.cameras.main;
        // 白天的環境光（上面為了馬斯克不在爐邊改成 18:00；只換光、不推作息）
        Object.assign(d.TimeSystem.time, {h:12, m:0});
        gs.setAmbient(0, d.TimeSystem.time);
        cam.stopFollow?.();
        cam.centerOn(go.x, go.y - 24);
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const px = (x, y) => new Promise(res => d.game.renderer.snapshotPixel(Math.round(go.x + x - cam.worldView.x), Math.round(go.y + y - cam.worldView.y), c => res([c.r, c.g, c.b])));
        const sample = async () => {await wait(250); return [await px(0, -24), await px(20, -10)];};
        v._setOutline(true);
        const off = await sample();
        go.op('use');
        // forge 切了前後片後火夾在中間、不是最後畫的：測試自己把粒子搬到最上面，重現 ADD 粒子最後畫的情況
        const em = v._shape.list.filter(o => o.type === 'ParticleEmitter').at(-1);
        if (em) v._shape.bringToTop(em);
        const on = await sample();
        v._setOutline(false);
        cam.startFollow?.(d.GM.player);
        return {off, on, last: v._shape.list.at(-1)?.type};
    }, forge);
    t.eq('（前提）點火後 _shape 最後一個是粒子', w.last, 'ParticleEmitter');
    t.check('hover 著點火不會整塊變白', w.on.every(c => !c.every(x => x >= 250)), JSON.stringify(w));
    t.eq('hover 著點火的 png 顏色＝熄火時', JSON.stringify(w.on), JSON.stringify(w.off));

    // 標了 outline 的 png 被 depth 高的 png 整個蓋住：外框照樣畫在最上面
    const px = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene'), cam = gs.cameras.main;
        const {default: Fixture} = await import('/src/items/fixture.js');
        d.DB._prefabDB.t_ol_px = {lab: 'x', zone: {x: -16, y: -32, w: 32, h: 32},
                                  parts: [{img: 'Barrel', outline: true}, {img: 'Crate', sx: 4, sy: 4, oy: 0.5, y: -16, depth: 1}]};
        const p = d.GM.player;
        const go = new Fixture(gs, p.x + 200, p.y + 200);
        go.uid = 987663; go.bb.prefab = 't_ol_px'; go.init_prefab();
        cam.stopFollow?.();
        cam.centerOn(go.x, go.y - 16);
        const src = gs.textures.get('Barrel').getSourceImage();
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const pick = (x, y) => new Promise(res => d.game.renderer.snapshotPixel(Math.round(go.x + x - cam.worldView.x), Math.round(go.y + y - cam.worldView.y), c => res([c.r, c.g, c.b])));
        const at = [src.width / 2 + 1.5, -src.height / 2];
        await wait(200);
        const off = await pick(...at);
        go.view._setOutline(true);
        await wait(200);
        const on = await pick(...at);
        go.view._setOutline(false);
        go.emit('remove');
        delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[987663];
        delete d.DB._prefabDB.t_ol_px;
        cam.startFollow?.(d.GM.player);
        return {off, on};
    });
    t.check('外框不被前面的 png 蓋掉：hover 時那點變白、平常不是白', px.on.every(c => c >= 240) && !px.off.every(c => c >= 240), JSON.stringify(px));
});
