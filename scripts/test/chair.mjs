// NPC 用 prefab（椅子）：prefab pts／weight、作息 do＝kind、先到先坐（isStandable）、滿了換一張、全滿站目的地每回合重找、走到才發現被坐走；node scripts/test/chair.mjs
// 測試裡臨時塞假的 tchair prefab＋work.json 一筆，借馬斯克 10:00 在 musk-p1 那筆作息
import {run} from './harness.mjs'

const MAP = 'm/m_04x05';

run('chair', async t => {
    await t.newGame();
    await t.eval(d => {Object.assign(d.TimeSystem.time, {h:10, m:0}); delete d.Record.game.schedule?.musk;});
    await t.gotoMap(MAP);

    const a = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const gs = d.game.scene.getScene('GameScene'), map = gs.map;
        d.DB._prefabDB.tchair = {kind:'tchair', weight:10, grid:{x:-16, y:-16, w:32, h:32}, pts:[{x:0, y:0}], parts:[]};
        d.DB._workDB.tchair = {range:5, face:false};

        const musk = d.objs().find(o => o.id === 'musk'), p1 = gs.named['musk-p1'];
        const sch = musk.coms.schedule;
        sch._stopWork(true);
        musk.bb.meta.schedule[d.Record.game.schedule.musk.i].do = 'tchair';

        // musk-p1 附近 2～4 格內兩個能站的格子，彼此不相鄰
        const [px, py] = map.worldToTile(p1.pos.x, p1.pos.y), cand = [];
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
            const m = Math.max(Math.abs(dx), Math.abs(dy));
            if (m < 2) continue;
            const w = map.tileToWorld(px + dx, py + dy);
            if (map.isStandable(w)) cand.push({w, m});
        }
        cand.sort((u, v) => u.m - v.m);
        const A = cand[0], B = cand.find(c => Math.max(Math.abs(c.w.x - A.w.x), Math.abs(c.w.y - A.w.y)) >= 3 * 32);
        const mk = (w) => {const go = new Fixture(gs, w.x, w.y); go.bb.prefab = 'tchair'; go.init_prefab(); return go;};
        const cA = mk(A.w), cB = mk(B.w);
        window.__ch = {cA, cB};
        const ptA = cA.getPts(musk)[0];
        return {weight: cA.view.weight, pts: JSON.stringify([ptA.x - cA.pos.x, ptA.y - cA.pos.y]), stand: map.isStandable(ptA), kind: cA.kind};
    });
    t.eq('prefab weight 套上', a.weight, 10);
    t.eq('prefab pts＝相對錨點的互動點', a.pts, '[0,0]');
    t.check('空椅子 isStandable（weight 10 < BLOCK）', a.stand);

    // 讓馬斯克照作息走（一步一步 updateSch），回傳他坐在哪張
    const walk = (n = 40) => t.eval(async (d, n) => {
        const musk = d.objs().find(o => o.id === 'musk'), sch = musk.coms.schedule, {cA, cB} = window.__ch;
        for (let i = 0; i < n && !sch._work; i++) {await musk.updateSch();}
        const o = sch._work?.target?.obj;
        return {on: o === cA ? 'A' : o === cB ? 'B' : null, atA: musk.isAt({getPts: () => cA.getPts(musk)}), atB: musk.isAt({getPts: () => cB.getPts(musk)})};
    }, n);
    const reset = () => t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), musk = d.objs().find(o => o.id === 'musk');
        musk.coms.schedule._stopWork(false);
        musk.updatePos(gs.named['musk-p1'].getPts(musk)[0]);
        musk.bb.go = null; musk.clearPath();
    });
    const sitPlayer = (which) => t.eval((d, which) => {
        const p = d.GM.player, c = which && window.__ch[`c${which}`];
        p.updatePos(c ? c.getPts(p)[0] : d.game.scene.getScene('GameScene').named['musk-p1'].getPts(p)[0]);
        if (!c) {p.updatePos({x: p.x + 32 * 6, y: p.y});}
    }, which);

    await reset();
    const b = await walk();
    t.eq('走到最近的空椅子坐下', b.on, 'A');
    t.check('站在座位點上', b.atA, JSON.stringify(b));

    // 玩家先坐了 A：換 B
    await reset();
    await sitPlayer('A');
    t.eq('A 有人（玩家）：換一張坐 B', (await walk()).on, 'B');

    // 兩張都滿：站在目的地、不工作；A 空出來就補上
    await reset();
    await t.eval(d => {
        const {cB} = window.__ch, musk = d.objs().find(o => o.id === 'musk'), gs = d.game.scene.getScene('GameScene');
        // 玩家還坐在 A；B 用加一個角色的 weight（BLOCK）當有人
        gs.map.updateGrid(cB.getPts(musk)[0], d.GM.W.BLOCK, {w: 32, h: 32});
        window.__blockB = () => gs.map.updateGrid(cB.getPts(musk)[0], -d.GM.W.BLOCK, {w: 32, h: 32});
    });
    const c = await walk(25);
    t.eq('全滿：不坐', c.on, null);
    await sitPlayer(null);
    t.eq('A 空出來：每回合重找→補上 A', (await walk()).on, 'A');

    // 走到才發現：往 A 走了幾步後玩家搶先坐 A → 停在旁邊、換 B
    await t.eval(() => window.__blockB());
    await reset();
    const e = await t.eval(async d => {
        const musk = d.objs().find(o => o.id === 'musk'), sch = musk.coms.schedule, {cA} = window.__ch;
        for (let i = 0; i < 3 && !sch._work; i++) {await musk.updateSch();}
        const goingA = musk.bb.go?.obj === cA;
        const p = d.GM.player; p.updatePos(cA.getPts(p)[0]);
        return {goingA, working: !!sch._work};
    });
    t.check('（前提）正在往 A 走、還沒坐', e.goingA && !e.working, JSON.stringify(e));
    t.eq('走到才發現 A 被坐走：換 B', (await walk()).on, 'B');

    // 實體化（_init）：A 有人 → 直接放在 B 上開坐
    await reset();
    await sitPlayer('A');
    const g = await t.eval(d => {
        const musk = d.objs().find(o => o.id === 'musk'), sch = musk.coms.schedule, {cB} = window.__ch;
        sch._init();
        return {on: sch._work?.target?.obj === cB, at: musk.isAt({getPts: () => cB.getPts(musk)})};
    });
    t.eq('實體化：放在空的座位上（A 有人→B）', JSON.stringify(g), '{"on":true,"at":true}');

    // face:false：坐下不轉身
    await sitPlayer(null);
    await reset();
    const f = await t.eval(async d => {
        const musk = d.objs().find(o => o.id === 'musk'), sch = musk.coms.schedule;
        let dir = null;
        for (let i = 0; i < 40 && !sch._work; i++) {dir = musk.faceDir(); await musk.updateSch();}
        return {before: dir, after: musk.faceDir(), working: !!sch._work};
    });
    t.check('face:false 坐下不轉身', f.working && f.before === f.after, JSON.stringify(f));
});
