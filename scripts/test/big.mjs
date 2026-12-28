// 佔多格角色（狼 2x1）：lazy 體型圖、錨點任選、整身站位／擊退／衝刺／命中／視線／瞄準、mapcheck；node scripts/test/big.mjs
// 角色直接 new 在地圖上一塊空地，牆用 map.setWeight／updateGrid 臨時改，測完還原
import {run} from './harness.mjs'
import {checkMapRoles} from '../../src/data/mapcheck.js'
import {bodyOf, footprint} from '../../src/data/navgrid.js'

run('佔多格角色', async t => {
    // ---- node：純函式 ----
    t.eq('bodyOf 狼（錨點在左格）', JSON.stringify(bodyOf({x:-16, y:-16, w:64, h:32})), JSON.stringify({tw:2, th:1, ax:0, ay:0}));
    t.eq('bodyOf 錨點在右格', JSON.stringify(bodyOf({x:-48, y:-16, w:64, h:32})), JSON.stringify({tw:2, th:1, ax:1, ay:0}));
    t.eq('bodyOf 2x2 錨點在左下', JSON.stringify(bodyOf({x:-16, y:-48, w:64, h:64})), JSON.stringify({tw:2, th:2, ax:0, ay:0}));
    t.eq('bodyOf 2x2 錨點在左上', JSON.stringify(bodyOf({x:-16, y:-16, w:64, h:64})), JSON.stringify({tw:2, th:2, ax:0, ay:1}));
    t.eq('bodyOf 沒 grid＝1x1', JSON.stringify(bodyOf(null)), JSON.stringify({tw:1, th:1, ax:0, ay:0}));
    t.eq('footprint 沒對齊的 64 寬壓到 3 格', JSON.stringify(footprint({x:42, y:16}, {w:64, h:32})), JSON.stringify({x0:0, y0:0, x1:2, y1:0}));

    {
        const map = {width:6, height:4, tilewidth:32, tileheight:32, layers:[], tilesets:[]};
        const grid = Array.from({length:4}, () => new Array(6).fill(1));
        grid[1][3] = 0;
        const roles = {wolf:{kind:'animal', grid:{x:-16, y:-16, w:64, h:32}}, man:{kind:'monster'}};
        const objs = [
            {id:1, type:'npc', props:{id:'wolf'}, x:2*32+16, y:1*32+16},      // 右半身在牆 (3,1)
            {id:2, type:'npc', props:{id:'wolf'}, x:5*32+16, y:2*32+16},      // 右半身出界
            {id:3, type:'npc', props:{id:'man'}, x:2*32+16, y:1*32+16},       // 1x1 同格：沒事
        ];
        const iss = checkMapRoles({map, tilesets:[], objs}, roles, grid);
        t.check('mapcheck：右半身壓牆', iss.some(i => i.oid === 1 && i.msg.includes('擋住') && i.msg.includes('3,1')), JSON.stringify(iss));
        t.check('mapcheck：右半身出界', iss.some(i => i.oid === 2 && i.msg.includes('超出')), JSON.stringify(iss));
        t.check('mapcheck：1x1 不受影響', !iss.some(i => i.oid === 3), JSON.stringify(iss));
    }

    // ---- 遊戲 ----
    await t.newGame();
    t.ok('開新遊戲');

    const r = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, W = d.GM.W, P = d.GM.player;
        const out = {};
        out.lazy0 = Object.keys(map.graphExt);

        // 找一塊 8x7 全空的地(weight 1、不擋、沒人)
        const occ = new Set(gs.roles.flatMap(r => r.tiles?.() ?? []).map(([x,y]) => `${x},${y}`));
        const free = (x,y) => map.isInside(x,y) && map.graph.grid[y][x].weight===1 && !map.isBlocked(x,y) && !occ.has(`${x},${y}`);
        let ox = -1, oy = -1;
        for (let y = 1; y < map.map.height-8 && ox<0; y++)
            for (let x = 1; x < map.map.width-9 && ox<0; x++)
            {
                let ok = true;
                for (let j = 0; j < 7 && ok; j++) for (let i = 0; i < 8 && ok; i++) ok = free(x+i, y+j);
                if (ok) {ox = x; oy = y;}
            }
        out.area = [ox, oy];
        if (ox<0) return out;
        const at = (i,j) => map.tileToWorld(ox+i, oy+j);
        const Npc = map.constructor.classOf('npc');
        const spawn = (id, i, j) => {const n = new Npc(gs, at(i,j).x, at(i,j).y); n.init_runtime(id); return n;};
        const wall = (i,j,on) => map.setWeight(at(i,j), on ? 0 : 1);

        // 玩家先搬開
        P.updatePos(at(7,6));

        const wolf = spawn('wolf', 0, 0);
        out.tile = JSON.stringify(wolf.bb.tile);
        out.tiles = JSON.stringify(wolf.tiles().map(([x,y]) => [x-ox, y-oy]));

        // 1. 尋路：(0,0)→(0,4)，牆在 (1,2)：直走右半身會撞牆
        wall(1,2,true);
        wolf.findPath({ep:at(0,4)});
        out.lazy1 = Object.keys(map.graphExt);
        const pts = wolf.bb.path?.pts ?? [];
        out.pathOk = wolf.bb.path?.state>0 && pts.length>0;
        out.pathBody = pts.every(p => {const [x,y] = map.worldToTile(p.x,p.y); return map.graph.grid[y][x].weight>0 && map.graph.grid[y][x+1].weight>0;});
        out.pathEnd = pts.length ? JSON.stringify(map.worldToTile(pts.at(-1).x, pts.at(-1).y).map((v,k)=>v-[ox,oy][k])) : null;
        wall(1,2,false);
        wolf.clearPath();

        // 2. 走一步前檢查(gw)：往右不會被自己擋；右前方有人＝擋
        const gw = wolf.ctx.gw;
        out.selfRight = gw(at(1,0));
        map.updateGrid(at(2,1), W.BLOCK, {w:32, h:32});
        out.blockedDiag = gw(at(1,1));
        map.updateGrid(at(2,1), -W.BLOCK, {w:32, h:32});

        // 3. 擊退：玩家在左邊推 2 格，(3,0) 是牆 → 只推 1 格(身體 1..2)
        P.updatePos(at(0,1));
        wolf.updatePos(at(0,0));
        P.updatePos(at(-1,0));
        wall(3,0,true);
        return {out, ox, oy};
    });

    const {out, ox, oy} = r;
    t.check('找到空地', out.area[0] >= 0, JSON.stringify(out.area));
    if (out.area[0] < 0) return;
    t.eq('進地圖只有 1x1(沒建體型圖)', JSON.stringify(out.lazy0), '[]');
    t.eq('狼 bb.tile', out.tile, JSON.stringify({tw:2, th:1, ax:0, ay:0}));
    t.eq('狼 tiles()＝錨點跟右邊一格', out.tiles, '[[0,0],[1,0]]');
    t.eq('第一次尋路才建 2x1', JSON.stringify(out.lazy1), '["2x1"]');
    t.check('繞牆找到路', out.pathOk);
    t.check('路上每一步整個身體都不在牆裡', out.pathBody);
    t.eq('終點＝(0,4)', out.pathEnd, '[0,4]');
    t.check('往右走一步不會被自己擋', out.selfRight > 0 && out.selfRight < 1000, out.selfRight);
    t.check('右半身前面有人＝擋', out.blockedDiag > 1000, out.blockedDiag);

    const k = await t.eval(async (d, ox, oy) => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, P = d.GM.player;
        const at = (i,j) => map.tileToWorld(ox+i, oy+j);
        const rel = (p) => map.worldToTile(p.x, p.y).map((v,k)=>v-[ox,oy][k]);
        const wolf = gs.roles.find(r => r.id==='wolf' && r.bb.tile.tw===2 && rel(r.pos)[1]===0 && rel(r.pos)[0]===0);
        const o = {};
        await P.coms.action._knock(wolf, 2);
        o.knock = JSON.stringify(rel(wolf.pos));
        map.setWeight(at(3,0), 1);
        // 擊退後 weight 登記在新位置
        o.knockW = [map.graph.grid[oy][ox+1].weight, map.graph.grid[oy][ox+2].weight, map.graph.grid[oy][ox].weight];
        wolf.updatePos(at(0,0));

        // 4. 衝刺落點：玩家在 (5,0)，狼身體 (0..1,0) → 落點貼右半身 (2,0)；玩家在 (2,1) 已貼身＝原地
        const ab = P.coms.ability;
        P.updatePos(at(5,0));
        const l1 = ab._dashLandingAt(wolf.footprint(), 5);
        o.dash = l1 && JSON.stringify(rel(l1));
        P.updatePos(at(2,1));
        const l2 = ab._dashLandingAt(wolf.footprint(), 5);
        o.dashAdj = l2 && JSON.stringify(rel(l2));
        o.roleAt = ab._roleAt(at(1,0)) === wolf;

        // 5. 範圍命中：中心在右半身 1x1 → 打到一次
        P.updatePos(at(5,5));
        const hits = ab._findTargets(at(1,0), 1, 1, false);
        o.area = hits.filter(h => h===wolf).length;

        // 6. 視線：狼搬到 (0,2)，直的穿過右半身 (1,2)
        wolf.updatePos(at(0,2));
        o.losBlocked = map.los(at(1,5), at(1,0), {roles:true});
        o.losFree = map.los(at(3,5), at(3,0), {roles:true});
        o.losToBody = map.los(at(1,5), at(1,2), {roles:true});
        wolf.updatePos(at(0,0));

        // 7. 瞄準
        o.aimR = JSON.stringify(rel(wolf.aimAt(at(5,0))));
        o.aimL = JSON.stringify(rel(wolf.aimAt(at(-3,0))));

        // 8. getValidPoint 整身：牆在 (1,1)，問 (0,1) → 不能是 (0,1)
        map.setWeight(at(1,1), 0);
        const vp = map.getValidPoint(at(0,1), {tile:wolf.bb.tile});
        o.valid = JSON.stringify(rel(vp));
        o.validBody = (() => {const [x,y] = map.worldToTile(vp.x, vp.y); return map.graph.grid[y][x].weight>0 && map.graph.grid[y][x+1].weight>0;})();
        map.setWeight(at(1,1), 1);

        // 靠近點：1x1 玩家靠近 2x1 狼＝左右各一、上下各兩
        o.approach = JSON.stringify(wolf.getPts(P).map(rel).sort());

        // 9. 命中特效：從右邊打＝炸在右半身、icon 在它上方 16；身上的 icon／泡泡在支點 x
        P.updatePos(at(5,0));
        const act = P.coms.action, aim = act._aim(wolf);
        o.hitAim = JSON.stringify(rel(aim));
        const fx0 = wolf.fx; let got = null;
        wolf.fx = (cfg) => {got = cfg;};
        act._hitFx({fx:{img:'fx-fire-impact'}, icon:'ab-fireball'}, wolf, aim);
        wolf.fx = fx0;
        o.hitIcon = got && [got.x, got.y];
        const view = wolf.view;
        Object.defineProperty(view, 'pivot', {get: () => ({x:16, y:-16}), configurable:true});
        const disp = wolf.coms.disp;
        wolf.speak('hi');
        o.speakX = disp._sz.x;
        wolf.speak(null);
        const n = wolf.list.length;
        wolf.fx({icon:'fx-fire-impact'});
        o.castX = wolf.list[n]?.x;
        delete view.pivot;
        return o;
    }, ox, oy);
    t.eq('擊退：撞牆前停下(只推 1 格)', k.knock, '[1,0]');
    t.check('擊退後 weight 在新身體上、舊格清掉', k.knockW[0] >= 1000 && k.knockW[1] >= 1000 && k.knockW[2] < 1000, JSON.stringify(k.knockW));
    t.eq('衝刺落點貼右半身', k.dash, '[2,0]');
    t.eq('貼著右半身＝已貼身(原地)', k.dashAdj, '[2,1]');
    t.check('_roleAt 點右半身選到狼', k.roleAt);
    t.eq('範圍只蓋右半身也命中、只算一次', k.area, 1);
    t.check('右半身擋視線', k.losBlocked === false);
    t.check('旁邊一格不擋', k.losFree === true);
    t.check('射向狼身上那格不被狼自己擋', k.losToBody === true);
    t.eq('從右邊瞄準＝右半身', k.aimR, '[1,0]');
    t.eq('從左邊瞄準＝錨點格', k.aimL, '[0,0]');
    t.check('getValidPoint 給的位置整隻站得下', k.validBody && k.valid !== '[0,1]', k.valid);
    t.eq('靠近點(1x1 靠近 2x1)', k.approach, JSON.stringify([[-1,0],[0,-1],[0,1],[1,-1],[1,1],[2,0]].sort()));
    t.eq('命中點＝離施法者最近那格(右半身)', k.hitAim, '[1,0]');
    t.eq('命中 icon 在命中點上方 16', JSON.stringify(k.hitIcon), '[32,-16]');
    t.eq('說話泡泡在支點 x', k.speakX, 16);
    t.eq('施法 icon 在支點 x', k.castX, 16);

    // ---- 錨點在右格、2x2 ----
    const v = await t.eval((d, ox, oy) => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map;
        const at = (i,j) => map.tileToWorld(ox+i, oy+j);
        const rel = (p) => map.worldToTile(p.x, p.y).map((v,k)=>v-[ox,oy][k]);
        gs.roles.filter(r => r.id==='wolf' && rel(r.pos)[1]>=0 && rel(r.pos)[1]<7 && rel(r.pos)[0]>=0 && rel(r.pos)[0]<8).forEach(r => {r.removeWeight(); r.destroy();});
        const base = d.DB.role('wolf');
        d.DB._roleDB.t_right = {...base, grid:{x:-48, y:-16, w:64, h:32}};
        d.DB._roleDB.t_2x2 = {...base, grid:{x:-16, y:-16, w:64, h:64}};    // 錨點在左上格(ay=1)，身體往下長
        const Npc = map.constructor.classOf('npc');
        const spawn = (id, i, j) => {const n = new Npc(gs, at(i,j).x, at(i,j).y); n.init_runtime(id); return n;};
        const o = {};

        const rw = spawn('t_right', 1, 0);
        o.rtile = JSON.stringify(rw.bb.tile);
        o.rtiles = JSON.stringify(rw.tiles().map(([x,y]) => [x-ox, y-oy]));
        map.setWeight(at(0,2), 0);
        rw.findPath({ep:at(1,4)});
        const pts = rw.bb.path?.pts ?? [];
        o.rpath = rw.bb.path?.state>0 && pts.length>0 && pts.every(p => {const [x,y] = map.worldToTile(p.x,p.y); return map.graph.grid[y][x].weight>0 && map.graph.grid[y][x-1].weight>0;});
        o.rend = pts.length ? JSON.stringify(rel(pts.at(-1))) : null;
        map.setWeight(at(0,2), 1);
        rw.clearPath();
        rw.removeWeight(); rw.destroy();

        const big = spawn('t_2x2', 2, 3);
        o.btile = JSON.stringify(big.bb.tile);
        o.btiles = JSON.stringify(big.tiles().map(([x,y]) => [x-ox, y-oy]).sort());
        big.findPath({ep:at(5,5)});
        o.bpath = big.bb.path?.state>0;
        o.keys = Object.keys(map.graphExt).sort();
        // th=2 同步：身體下排右格 (3,4) 變牆 → 錨點 (2,3) 那格的體型 weight 變 0
        big.removeWeight();
        const before = map.getWeightByTile(ox+2, oy+3, big.bb.tile);
        map.setWeight(at(3,4), 0);
        const after = map.getWeightByTile(ox+2, oy+3, big.bb.tile);
        map.setWeight(at(3,4), 1);
        o.sync = [before, after, map.getWeightByTile(ox+2, oy+3, big.bb.tile)];
        big.destroy();
        return o;
    }, ox, oy);
    t.eq('錨點在右格：bb.tile', v.rtile, JSON.stringify({tw:2, th:1, ax:1, ay:0}));
    t.eq('錨點在右格：tiles()＝左邊一格跟錨點', v.rtiles, '[[0,0],[1,0]]');
    t.check('錨點在右格：路上整身不在牆裡', v.rpath);
    t.check('錨點在右格：終點身體蓋到 (1,4)', v.rend === '[1,4]' || v.rend === '[2,4]', v.rend);
    t.eq('2x2 錨點左上：bb.tile', v.btile, JSON.stringify({tw:2, th:2, ax:0, ay:1}));
    t.eq('2x2 錨點左上：tiles() 往右往下', v.btiles, JSON.stringify([[2,3],[2,4],[3,3],[3,4]].sort()));
    t.check('2x2：尋路不炸', v.bpath);
    t.eq('建出 2x1、2x2 兩張', JSON.stringify(v.keys), '["2x1","2x2"]');
    t.eq('2x2：下排變牆會同步(th=2 迴圈)', JSON.stringify(v.sync), '[1,0,1]');

    // ---- 給點當目的地：身體蓋到就算到 ----
    const c = await t.eval((d, ox, oy) => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, W = d.GM.W;
        const at = (i,j) => map.tileToWorld(ox+i, oy+j);
        const rel = (p) => map.worldToTile(p.x, p.y).map((v,k)=>v-[ox,oy][k]);
        const Npc = map.constructor.classOf('npc');
        const o = {};
        o.cover = JSON.stringify(map.coverEps(at(1,1), {tw:2, th:1, ax:0, ay:0}).map(rel));
        o.cover22 = JSON.stringify(map.coverEps(at(1,1), {tw:2, th:2, ax:0, ay:1}).map(rel));
        o.cover1 = JSON.stringify(map.coverEps(at(1,1)).map(rel));

        // 馬身體 (2..3,0)，人在 (2,1)，點 (1,1)：錨點放 (1,1) 會撞人 → 改站 (0..1,1)
        const wolf = new Npc(gs, at(2,0).x, at(2,0).y); wolf.init_runtime('wolf');
        map.updateGrid(at(2,1), W.BLOCK, {w:32, h:32});
        wolf.findPath({ep:at(1,1)});
        const pts = wolf.bb.path?.pts ?? [];
        o.ok = wolf.bb.path?.state>0 && pts.length>0;
        o.end = pts.length ? JSON.stringify(rel(pts.at(-1))) : null;
        wolf.clearPath();
        // 游標預覽：方塊畫在游標格 (1,1)、錨點 (0,1) 不在游標格＝最後一點要畫
        const P0 = d.GM.player, mkey = d.GM.ICON.MARK.split(':')[0];
        d.GM.player = wolf;
        gs.showPath(at(1,1));
        d.GM.player = P0;
        const sp = gs.children.list.find(c => c.texture?.key===mkey && c.depth===Infinity && c.visible);
        o.mark = sp ? JSON.stringify(rel(sp)) : null;
        o.markEnd = gs._path ? JSON.stringify(rel(gs._path.ep)) : null;
        o.dots = gs._path?.pts?.length ?? -1;
        gs._path = null;
        let n = 0;
        const g = wolf.coms[Object.keys(wolf.coms).find(k => wolf.coms[k]._showPath)]?._graph;
        if (g) {const f = g.fillCircleShape; g.fillCircleShape = (...a) => {n++; return f.apply(g, a);}; wolf.showPath({ep:at(1,1)}); g.fillCircleShape = f;}
        o.drawn = n;
        wolf.clearPath();
        // 身體已經蓋住目的地＝原地
        wolf.findPath({ep:at(3,0)});
        o.here = wolf.bb.path?.state>0 && wolf.bb.path.pts.length===0;
        wolf.clearPath();
        map.updateGrid(at(2,1), -W.BLOCK, {w:32, h:32});
        wolf.removeWeight(); wolf.destroy();
        return o;
    }, ox, oy);
    t.eq('coverEps 2x1：錨點在 ep 排第一、再左一格', c.cover, '[[1,1],[0,1]]');
    t.eq('coverEps 2x2 錨點左上(身體往下長)', c.cover22, JSON.stringify([[1,1],[0,0],[1,0],[0,1]]));
    t.eq('coverEps 1x1＝只有 ep', c.cover1, '[[1,1]]');
    t.check('錨點撞人時改用身體蓋到目的地的位置', c.ok);
    t.eq('終點＝(0,1)（身體 0..1 蓋到 (1,1)）', c.end, '[0,1]');
    t.check('身體已蓋住目的地＝不用走', c.here);
    t.eq('游標預覽：錨點＝(0,1)', c.markEnd, '[0,1]');
    t.eq('游標預覽：方塊畫在游標格 (1,1)', c.mark, '[1,1]');
    t.eq('錨點≠游標格：最後一點也畫', c.drawn, c.dots);

    // ---- 技能射程看整個身體、瞄準避開被牆擋的格子 ----
    const s = await t.eval((d, ox, oy) => {
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, P = d.GM.player;
        const at = (i,j) => map.tileToWorld(ox+i, oy+j);
        const rel = (p) => map.worldToTile(p.x, p.y).map((v,k)=>v-[ox,oy][k]);
        const Npc = map.constructor.classOf('npc');
        gs.roles = gs.roles.filter(r => r.scene);   // 前面段落 destroy() 的測試角色還留在清單裡
        const wolf = new Npc(gs, at(0,1).x, at(0,1).y); wolf.init_runtime('wolf');    // 身體 (0..1,1)
        const ab = P.coms.ability, o = {};
        const resolve = (ability, pt) => {ab._ability = ability; ab._rangeGrid = null; const r = ab._resolveTargets(wolf, pt); ab._ability = null; ab._rangeGrid = null; return r;};

        // 1. 單體：玩家 (5,1)，錨點離 5、右半身離 4
        P.updatePos(at(5,1));
        const fb = d.DB.ability('fireball');
        o.single4 = resolve({...fb, range:4})?.[0] === wolf;
        o.single3 = resolve({...fb, range:3});

        // 2. 群體：點右半身(範圍內)、錨點在範圍外
        o.group = (resolve({tag:'atk', scope:'group', w:9, h:9, range:4}, at(1,1)) ?? []).includes(wolf);

        // 3. 瞄準：玩家 (1,4) 正下方，(1,2) 是牆 → 瞄錨點格 (0,1)；兩條都擋 → 退回最近 (1,1)
        P.updatePos(at(1,4));
        const bg = map.blockGrid, [wx,wy] = [ox+1, oy+2], [vx,vy] = [ox, oy+2], [ux,uy] = [ox, oy+3];
        bg[wy][wx] = 1;
        o.aimWall = JSON.stringify(rel(wolf.aimAt(P)));
        bg[vy][vx] = 1; bg[uy][ux] = 1;
        o.aimAll = JSON.stringify(rel(wolf.aimAt(P)));
        bg[wy][wx] = 0; bg[vy][vx] = 0; bg[uy][ux] = 0;
        o.aimFree = JSON.stringify(rel(wolf.aimAt(P)));
        wolf.removeWeight(); wolf.destroy();
        return o;
    }, ox, oy);
    t.check('單體：右半身在射程內就打得到(錨點在外)', s.single4);
    t.eq('單體：整隻都在射程外＝打不到', s.single3, null);
    t.check('群體：點右半身(錨點在範圍外)放得出來', s.group);
    t.eq('瞄準：最近那格被牆擋 → 瞄看得到的錨點格', s.aimWall, '[0,1]');
    t.eq('瞄準：全部被擋 → 退回最近那格', s.aimAll, '[1,1]');
    t.eq('瞄準：沒牆＝最近那格', s.aimFree, '[1,1]');
});
