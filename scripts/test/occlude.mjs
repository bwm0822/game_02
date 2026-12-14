// 遮擋挖洞(docs/occlusion.md)：前景像素蓋住角色 ≥ ON 挖洞、遲滯、視線、洞裡點擊讓給角色；node scripts/test/occlude.mjs
import {run} from './harness.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms));
// 無頭時鐘慢，洞的動畫用輪詢等
async function until(fn, ms = 5000)
{
    const end = Date.now() + ms;
    let s;
    while (Date.now() < end) {s = await fn(); if (s.ok) return s; await wait(100);}
    return s;
}

run('遮擋挖洞', async t => {
    await t.newGame();

    // 找一個前景＋站在它後面(錨點 y 比較小)被蓋最多的格子，把玩家搬過去
    const pick = await t.eval(async d => {
        const {coverRatio} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, T = d.GM.TILE_W;
        const pr = p.getShapeRect(), ox = pr.x - p.x, oy = pr.y - p.y;
        const roles = new Set(gs.roles);
        let best = null;
        for (const o of Object.values(gs.gos))
        {
            if (!o.occSprites || roles.has(o) || !o.visible) continue;
            const imgs = o.occSprites();
            if (!imgs.length) continue;
            const r = o.getShapeRect();
            for (let y = Math.floor(r.y / T) * T + T / 2; y < o.y; y += T)
                for (let x = Math.floor(r.x / T) * T + T / 2; x < r.right; x += T)
                {
                    const ratio = coverRatio(new Phaser.Geom.Rectangle(x + ox, y + oy, pr.width, pr.height), imgs);
                    const score = ratio + (o.view._zone ? 1 : 0);   // 有 zone 的優先(測點擊)
                    if (ratio >= 0.6 && (!best || score > best.score)) best = {o, x, y, ratio, score};
                }
        }
        if (!best) return null;
        window.__occ = best.o;
        p.updatePos({x: best.x, y: best.y});
        return {x: best.x, y: best.y, ratio: best.ratio, zone: !!best.o.view._zone, pf: best.o.view.prefab ?? best.o.view.key};
    });
    if (!pick) return t.fail('起始地圖找不到可以躲的前景');
    t.ok(`玩家躲到 ${pick.pf} 後面 (${pick.x},${pick.y})，蓋住 ${Math.round(pick.ratio * 100)}%`);
    await wait(400);

    const st = () => t.eval(d => {
        const v = window.__occ.view, h = v._holes;
        return {n: h?.length ?? 0, rx: h?.[0]?.rx ?? 0, full: d.GM.player.getShapeRect().width / 2 * d.GM.HOLE.SCALE,
                mask: !!v._shape.mask, inv: !!v._shape.mask?.invertAlpha};
    });
    const full = await until(async () => {const s = await st(); return {...s, ok: s.n === 1 && Math.abs(s.rx - s.full) < 0.01};});
    let s = await st();
    t.check('蓋住 ≥ ON：前景挖洞', s.n === 1 && s.rx > 0, JSON.stringify(s));
    t.check('前景掛反向遮罩', s.mask && s.inv, JSON.stringify(s));
    t.check('洞長到全大(角色框 ×SCALE)', full.ok, JSON.stringify(full));

    // 洞裡的點擊讓給角色：前景 zone 在洞中心點不到、洞外點得到
    if (pick.zone)
    {
        const hit = await t.eval(d => {
            const v = window.__occ.view, z = v._zone, h = v._holes[0];
            const test = (wx, wy) => {
                const p = z.getWorldTransformMatrix().applyInverse(wx, wy);
                const x = p.x + z.displayOriginX, y = p.y + z.displayOriginY;
                const inside = x >= 0 && y >= 0 && x < z.width && y < z.height;
                return inside ? z.input.hitAreaCallback(z.input.hitArea, x, y, z) : null;
            };
            const zr = z.getBounds();
            // zone 裡離洞最遠的角
            const corners = [[zr.x + 1, zr.y + 1], [zr.right - 1, zr.y + 1], [zr.x + 1, zr.bottom - 1], [zr.right - 1, zr.bottom - 1]];
            const out = corners.find(([x, y]) => !v._inHole(x, y));
            return {center: test(h.x, h.y), out: out ? test(...out) : 'none'};
        });
        t.check('洞中心：前景 zone 點不到', hit.center === false || hit.center === null, JSON.stringify(hit));
        t.check('洞外：前景 zone 點得到', hit.out === true || hit.out === 'none', JSON.stringify(hit));
    }
    else t.ok('（這個前景沒有 zone，略過點擊）');

    // 真的畫出洞(遮罩跟 Light2D 一起)：洞裡、角色框外的一點，有洞跟沒洞的顏色不一樣
    const px = () => t.eval(d => new Promise(res => {
        const gs = d.game.scene.getScene('GameScene'), cam = gs.cameras.main, r = d.GM.player.getShapeRect();
        const h = {x: r.centerX + r.width / 2 * d.GM.HOLE.SCALE * 0.85, y: r.centerY};
        const x = Math.round((h.x - cam.worldView.x) * cam.zoom), y = Math.round((h.y - cam.worldView.y) * cam.zoom);
        d.game.renderer.snapshotPixel(x, y, c => res([c.r, c.g, c.b]));
    }));
    const withHole = await px();
    const H1 = await t.eval(d => ({...d.GM.HOLE}));
    await t.eval(d => {d.GM.HOLE.ON = 2; d.GM.HOLE.OFF = 2;});
    await until(async () => {const s = await st(); return {ok: s.n === 0};});
    const noHole = await px();
    await t.eval((d, h) => Object.assign(d.GM.HOLE, h), H1);
    await until(async () => {const s = await st(); return {ok: s.n === 1 && Math.abs(s.rx - s.full) < 0.01};});
    t.check('畫面上真的挖掉(洞裡像素跟沒洞時不同)', withHole.join() !== noHole.join(), `有洞 ${withHole} 沒洞 ${noHole}`);

    // 遲滯：門檻夾住目前比例
    const ratio = await t.eval(async d => {
        const {coverRatio} = await import('/src/core/occlusion.js');
        return coverRatio(d.GM.player.getShapeRect(), window.__occ.occSprites());
    });
    const H0 = await t.eval(d => ({...d.GM.HOLE}));
    await t.eval((d, r) => {d.GM.HOLE.ON = r + 0.01; d.GM.HOLE.OFF = r - 0.01;}, ratio);
    await wait(300);
    s = await st();
    t.check('開著的洞：比例 < ON 但 ≥ OFF 不關', s.n === 1 && s.rx > 0, JSON.stringify(s));
    await t.eval((d, r) => {d.GM.HOLE.OFF = r + 0.01;}, ratio);
    s = await until(async () => {const s = await st(); return {...s, ok: s.n === 0};});
    t.check('掉到 < OFF：洞縮回拿掉、遮罩清掉', s.n === 0 && !s.mask, JSON.stringify(s));
    await wait(300);
    s = await st();
    t.check('關著的洞：比例 < ON 不開', s.n === 0, JSON.stringify(s));
    await t.eval((d, h) => Object.assign(d.GM.HOLE, h), H0);
    s = await until(async () => {const s = await st(); return {...s, ok: s.n === 1};});
    t.check('門檻還原：洞再開', s.n === 1, JSON.stringify(s));

    // 其他角色：要看得到(los，角色不擋)才算；玩家永遠算
    const npc = await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, o = window.__occ;
        const npc = gs.roles.find(r => r !== p && r.visible);
        if (!npc) return null;
        // 玩家搬到前景前面(看得到)，npc 搬到剛剛玩家躲的位置
        const at = {x: p.x, y: p.y};
        let opts = null;
        const los = gs.map.los.bind(gs.map);
        gs.map.los = (a, b, o2) => {if (b === npc.pos || (b.x === npc.x && b.y === npc.y)) opts = o2; return !!window.__losOk;};
        window.__losOk = true;
        p.updatePos({x: at.x, y: o.y + 2 * d.GM.TILE_H});
        npc.updatePos(at);
        window.__los = los;
        window.__opts = () => opts;
        return {id: npc.id};
    });
    if (!npc) t.fail('地圖上沒有其他角色');
    else
    {
        const holes = () => t.eval(d => (window.__occ.view._holes ?? []).length);
        npc.seen = (await until(async () => {const n = await holes(); return {n, ok: n === 1};})).n;
        await t.eval(d => {window.__losOk = false;});
        npc.blind = (await until(async () => {const n = await holes(); return {n, ok: n === 0};})).n;
        npc.opts = await t.eval(d => {const o = window.__opts(); d.game.scene.getScene('GameScene').map.los = window.__los; return o;});
        t.check(`看得到的 ${npc.id} 躲前景後面：挖洞`, npc.seen === 1, JSON.stringify(npc));
        t.check('看不到(los 斷)：不挖洞', npc.blind === 0, JSON.stringify(npc));
        t.check('視線不算角色擋(roles:false)', npc.opts?.roles === false, JSON.stringify(npc.opts));
    }
});
