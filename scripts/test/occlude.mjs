// 遮擋挖洞(docs/occlusion.md)：前景像素蓋住被蓋者剪影 ≥ ON 挖洞、遲滯、視線、洞裡點擊讓給角色；node scripts/test/occlude.mjs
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
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, T = d.GM.TILE_W;
        const pts = samplePts(p);
        const roles = new Set(gs.roles);
        let best = null;
        for (const o of Object.values(gs.gos))
        {
            if (!o.occSprites || roles.has(o) || o.isDrop || !o.visible) continue;
            const imgs = o.occSprites();
            if (!imgs.length) continue;
            const r = o.getShapeRect();
            for (let y = Math.floor(r.y / T) * T + T / 2; y < o.y; y += T)
                for (let x = Math.floor(r.x / T) * T + T / 2; x < r.right; x += T)
                {
                    const ratio = coverRatio(pts, imgs, x - p.x, y - p.y);
                    const score = ratio + (o.view._zone ? 1 : 0);   // 有 zone 的優先(測點擊)
                    if (ratio >= d.GM.HOLE.ON && (!best || score > best.score)) best = {o, x, y, ratio, score};
                }
        }
        if (!best) return null;
        window.__occ = best.o;
        p.updatePos({x: best.x, y: best.y});
        return {x: best.x, y: best.y, ratio: best.ratio, zone: !!best.o.view._zone, pf: best.o.view.prefab ?? best.o.view.key};
    });
    if (!pick) return t.fail('起始地圖找不到可以躲的前景');
    t.ok(`玩家躲到 ${pick.pf} 後面 (${pick.x},${pick.y})，蓋住 ${Math.round(pick.ratio * 100)}%`);
    const sil = await t.eval(async d => {
        const {samplePts} = await import('/src/core/occlusion.js');
        const {COLS, ROWS} = d.GM.HOLE;
        return {n: samplePts(d.GM.player).length, all: COLS * ROWS};
    });
    t.check('取樣點只留剪影上的(比整個框少)', sil.n > 0 && sil.n < sil.all, JSON.stringify(sil));
    await wait(400);

    const st = () => t.eval(d => {
        const v = window.__occ.view, h = v._holes;
        return {n: h?.length ?? 0, k: h?.[0]?.k ?? 0, mask: !!v._shape.mask, inv: !!v._shape.mask?.invertAlpha,
                bitmap: !!v._shape.mask?.bitmapMask};
    });
    const full = await until(async () => {const s = await st(); return {...s, ok: s.n === 1 && s.k === 1};});
    let s = await st();
    t.check('蓋住 ≥ ON：前景挖洞', s.n === 1 && s.k > 0, JSON.stringify(s));
    t.check('前景掛反向 BitmapMask', s.mask && s.inv && s.bitmap, JSON.stringify(s));
    t.check('洞淡入到全開(k=1)', full.ok, JSON.stringify(full));

    // 剪影本身上的點(玩家框中間往下找)、剪影外 PAD/2 的點(往右走出剪影再 +PAD/2)
    const spots = await t.eval(d => {
        const h = window.__occ.view._holes[0], r = d.GM.player.getShapeRect();
        let on = null;
        for (let y = r.centerY; y < r.bottom && !on; y += 2) if (h.hit(r.centerX, y)) on = {x: r.centerX, y};
        if (!on) return null;
        let x = on.x;
        while (h.hit(x, on.y) && x < r.right + 64) x++;
        return {on, ring: {x: x + d.GM.HOLE.PAD / 2, y: on.y}};
    });
    if (!spots) t.fail('玩家框中線上找不到剪影像素');

    // 洞裡的點擊讓給角色：剪影上點不到前景、洞外點得到；外擴那圈還是前景的
    if (pick.zone && spots)
    {
        const hit = await t.eval((d, sp) => {
            const v = window.__occ.view, z = v._zone;
            const test = (wx, wy) => {
                const p = z.getWorldTransformMatrix().applyInverse(wx, wy);
                const x = p.x + z.displayOriginX, y = p.y + z.displayOriginY;
                const inside = x >= 0 && y >= 0 && x < z.width && y < z.height;
                return inside ? z.input.hitAreaCallback(z.input.hitArea, x, y, z) : null;
            };
            const zr = z.getBounds();
            const corners = [[zr.x + 1, zr.y + 1], [zr.right - 1, zr.y + 1], [zr.x + 1, zr.bottom - 1], [zr.right - 1, zr.bottom - 1]];
            const out = corners.find(([x, y]) => !v._inHole(x, y));
            return {on: test(sp.on.x, sp.on.y), ring: test(sp.ring.x, sp.ring.y), ringIn: v._inHole(sp.ring.x, sp.ring.y),
                    out: out ? test(...out) : 'none'};
        }, spots);
        t.check('剪影上：前景 zone 點不到', hit.on === false || hit.on === null, JSON.stringify(hit));
        t.check('外擴那圈：不算洞裡(點前景)', hit.ringIn === false, JSON.stringify(hit));
        t.check('洞外：前景 zone 點得到', hit.out === true || hit.out === 'none', JSON.stringify(hit));
    }
    else t.ok('（這個前景沒有 zone，略過點擊）');

    // 真的畫出洞(遮罩跟 Light2D 一起)：剪影外 PAD/2(外擴那圈)，有洞跟沒洞的顏色不一樣；剪影外 PAD+SOFT+3 一樣
    const px = (dx = 0) => t.eval((d, a) => new Promise(res => {
        const cam = d.game.scene.getScene('GameScene').cameras.main;
        const x = Math.round((a.x - cam.worldView.x) * cam.zoom), y = Math.round((a.y - cam.worldView.y) * cam.zoom);
        d.game.renderer.snapshotPixel(x, y, c => res([c.r, c.g, c.b]));
    }), {x: spots.ring.x + dx, y: spots.ring.y});
    // 鏡頭跟隨有 lerp、無頭時鐘慢：直接對準玩家，取樣點才在畫面裡
    await t.eval(d => {const cam = d.game.scene.getScene('GameScene').cameras.main; cam.stopFollow(); cam.centerOn(d.GM.player.x, d.GM.player.y);});
    const far = 4 + Math.ceil((await t.eval(d => d.GM.HOLE.PAD / 2 + d.GM.HOLE.SOFT)));
    const withHole = await px(), farHole = await px(far), soft = await px(4);
    const H1 = await t.eval(d => ({...d.GM.HOLE}));
    await t.eval(d => {d.GM.HOLE.ON = 2; d.GM.HOLE.OFF = 2;});
    await until(async () => {const s = await st(); return {ok: s.n === 0};});
    const noHole = await px(), farNo = await px(far), softNo = await px(4);
    await t.eval((d, h) => Object.assign(d.GM.HOLE, h), H1);
    await until(async () => {const s = await st(); return {ok: s.n === 1 && s.k === 1};});
    t.check('畫面上真的挖掉(外擴那圈像素跟沒洞時不同)', withHole.join() !== noHole.join(), `有洞 ${withHole} 沒洞 ${noHole}`);
    t.check('柔邊外：前景照舊(像素跟沒洞時一樣)', farHole.join() === farNo.join(), `有洞 ${farHole} 沒洞 ${farNo}`);

    // hover 不吃掉洞：前景＝疊複本畫外圈(_shape 不掛 postPipeline)；洞裡的角色＝rexOutline，烤剪影時暫停
    // (hoverPoly／fill 另有畫法，這裡拿掉只測描外圈)
    await t.eval(d => {const v = window.__occ.view; if (v._pf) {window.__pf = v._pf; v._pf = {...v._pf, hoverPoly: null, hover: null};} v._setOutline(true);});
    await wait(300);
    const hv = await t.eval(d => {const v = window.__occ.view; return {ring: !!v._ring, post: !!v._shape.hasPostPipeline, mask: !!v._shape.mask};});
    const hvPx = await px();
    await t.eval(d => {const v = window.__occ.view; v._setOutline(false); if (window.__pf) v._pf = window.__pf;});
    t.check('hover 前景：疊外圈、_shape 不掛 postPipeline、遮罩還在', hv.ring && !hv.post && hv.mask, JSON.stringify(hv));
    t.check('hover 前景：洞照樣畫出來', hvPx.join() === withHole.join(), `hover ${hvPx} 有洞 ${withHole} 沒洞 ${noHole}`);
    t.check('取樣點在柔邊上(有洞沒洞不同)', soft.join() !== softNo.join(), `有洞 ${soft} 沒洞 ${softNo}`);
    await t.eval(d => d.GM.player.view._setOutline(true));
    await wait(300);
    const hpPx = await px(4);
    await t.eval(d => d.GM.player.view._setOutline(false));
    t.check('hover 洞裡的角色：洞照樣畫出來', hpPx.join() === soft.join(), `hover ${hpPx} 有洞 ${soft} 沒洞 ${softNo}`);

    // 遲滯：門檻夾住目前比例
    const ratio = await t.eval(async d => {
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        return coverRatio(samplePts(d.GM.player), window.__occ.occSprites());
    });
    const H0 = await t.eval(d => ({...d.GM.HOLE}));
    await t.eval((d, r) => {d.GM.HOLE.ON = r + 0.01; d.GM.HOLE.OFF = r - 0.01;}, ratio);
    await wait(300);
    s = await st();
    t.check('開著的洞：比例 < ON 但 ≥ OFF 不關', s.n === 1 && s.k > 0, JSON.stringify(s));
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

    // 掉落物(Pickup)躲前景後面：挖洞、洞裡點得到它；掉落物不當前景
    const drop = await t.eval(async d => {
        const Map = (await import('/src/manager/map.js')).default;
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, o = window.__occ, T = d.GM.TILE_W;
        for (const r of gs.roles) if (r !== p) r.updatePos({x: o.x, y: o.y + 6 * T});
        const pk = new (Map.classOf('pickup'))(gs, 0, 0).init_runtime({id: 'helmet_01', count: 1});
        const pts = samplePts(pk);
        const imgs = o.occSprites(), or = o.getShapeRect();
        let best = null;
        for (let y = Math.floor(or.y / T) * T + T / 2; y < o.y; y += T)
            for (let x = Math.floor(or.x / T) * T + T / 2; x < or.right; x += T)
            {
                const ratio = coverRatio(pts, imgs, x - pk.x, y - pk.y);
                if (!best || ratio > best.ratio) best = {x, y, ratio};
            }
        pk.updatePos({x: best.x, y: best.y});
        p.updatePos({x: best.x, y: best.y + 4 * T});    // RANGE 內
        window.__pk = pk;
        window.__los = gs.map.los;
        gs.map.los = () => true;     // 視線另外測過，這裡只看掉落物
        return best;
    });
    t.ok(`掉落物放在前景後面 (${drop.x},${drop.y})，蓋住 ${Math.round(drop.ratio * 100)}%`);
    if (drop.ratio < 0.8) t.fail('前景後面找不到能蓋住掉落物的格子');
    else
    {
        const ds = () => t.eval(d => {
            const m = d.game.scene.getScene('GameScene').occlusion._occ.get(window.__occ);
            return {k: m?.get(window.__pk)?.k ?? 0};
        });
        const s1 = await until(async () => {const s = await ds(); return {...s, ok: s.k === 1};});
        t.check('掉落物躲前景後面：挖洞', s1.ok, JSON.stringify(s1));
        const hit = await t.eval(async d => {
            const {opaqueAt} = await import('/src/core/occlusion.js');
            const z = window.__occ.view._zone, pk = window.__pk, r = pk.getShapeRect(), img = pk.occSprites()[0];
            if (!z) return 'nozone';
            let at = null;
            for (let y = r.y; y < r.bottom && !at; y += 1) for (let x = r.x; x < r.right && !at; x += 1) if (opaqueAt(img, x, y)) at = {x, y};
            if (!at) return 'noopaque';
            const p = z.getWorldTransformMatrix().applyInverse(at.x, at.y);
            const x = p.x + z.displayOriginX, y = p.y + z.displayOriginY;
            return x >= 0 && y >= 0 && x < z.width && y < z.height ? z.input.hitAreaCallback(z.input.hitArea, x, y, z) : null;
        });
        t.check('洞裡：前景 zone 點不到(讓給掉落物)', hit === false || hit === null || hit === 'nozone', JSON.stringify(hit));
        // 掉落物不當前景：玩家站到掉落物正後面也不挖它
        const self = await t.eval(d => {
            const pk = window.__pk;
            d.GM.player.updatePos({x: pk.x, y: pk.y - d.GM.TILE_H / 2});
            return new Promise(res => setTimeout(() => res({holes: (pk.view._holes ?? []).length, mask: !!pk.view._shape.mask}), 400));
        });
        t.check('掉落物不當前景(不被挖)', self.holes === 0 && !self.mask, JSON.stringify(self));
        await t.eval(d => window.__pk._remove());
    }

    // 裝置(Fixture)躲前景後面：挖洞；火牆(HazardZone)不挖
    const dev = await t.eval(async d => {
        const Map = (await import('/src/manager/map.js')).default;
        const HazardZone = (await import('/src/items/hazardzone.js')).default;
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, o = window.__occ, T = d.GM.TILE_W;
        const pot = new (Map.classOf('pot'))(gs, 0, 0).init_runtime({id: 'pot'});
        const pts = samplePts(pot);
        const imgs = o.occSprites(), or = o.getShapeRect();
        let best = null;
        for (let y = Math.floor(or.y / T) * T + T / 2; y < o.y; y += T)
            for (let x = Math.floor(or.x / T) * T + T / 2; x < or.right; x += T)
            {
                const ratio = coverRatio(pts, imgs, x - pot.x, y - pot.y);
                if (!best || ratio > best.ratio) best = {x, y, ratio};
            }
        pot.updatePos({x: best.x, y: best.y});
        p.updatePos({x: best.x, y: best.y + 4 * T});
        const fw = new HazardZone(gs, best.x, best.y).init_runtime({...d.DB.ability('firewall'), zoneW: 1, zoneH: 1, zoneDur: 99}, null);
        window.__pot = pot; window.__fw = fw;
        return {...best, isFixture: pot.isFixture === true};
    });
    t.ok(`裝置(鍋子)放在前景後面 (${dev.x},${dev.y})，蓋住 ${Math.round(dev.ratio * 100)}%`);
    if (dev.ratio < 0.8) t.fail('前景後面找不到能蓋住裝置的格子');
    else
    {
        const fs = () => t.eval(d => {
            const m = d.game.scene.getScene('GameScene').occlusion._occ.get(window.__occ);
            return {pot: m?.get(window.__pot)?.k ?? 0, fw: m?.has(window.__fw) ?? false};
        });
        const s1 = await until(async () => {const s = await fs(); return {...s, ok: s.pot === 1};});
        t.check('裝置躲前景後面：挖洞', s1.ok, JSON.stringify(s1));
        t.check('火牆躲前景後面：不挖', !s1.fw, JSON.stringify(s1));
    }
    await t.eval(d => {window.__pot._remove(); window.__fw._remove();});
    await t.eval(d => {d.game.scene.getScene('GameScene').map.los = window.__los;});

    // 房子(isBlock)後面的掉落物：真的 los，正前方被房子擋＝不挖，側面看得到＝挖
    const house = await t.eval(async d => {
        const Map = (await import('/src/manager/map.js')).default;
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), map = gs.map, p = d.GM.player;
        const o = Object.values(gs.gos).find(g => ['house-01', 'house-02', 'inn-01'].includes(g.bb?.prefab));
        if (!o) return null;
        for (const r of gs.roles) if (r !== p) r.updatePos({x: o.x, y: o.y + 8 * d.GM.TILE_H});
        const ts = o.tiles(), xs = ts.map(t => t[0]), ys = ts.map(t => t[1]);
        const cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2), top = Math.min(...ys), bot = Math.max(...ys), right = Math.max(...xs);
        const pk = new (Map.classOf('pickup'))(gs, 0, 0).init_runtime({id: 'helmet_01', count: 1});
        const pts = samplePts(pk);
        let best = null;
        for (let ty = top - 1; ty >= top - 3; ty--)
        {
            const w = map.tileToWorld(cx, ty);
            const ratio = coverRatio(pts, o.occSprites(), w.x - pk.x, w.y - pk.y);
            if (!best || ratio > best.ratio) best = {ty, ratio, w};
        }
        pk.updatePos(best.w);
        window.__pk = pk; window.__house = o;
        const front = map.tileToWorld(cx, bot + 1), side = map.tileToWorld(right + 1, best.ty);
        return {prefab: o.bb.prefab, ratio: best.ratio, front, side, block: map.isBlocked(cx, bot),
                losFront: map.los(front, best.w, {roles: false}), losSide: map.los(side, best.w, {roles: false})};
    });
    if (!house) t.fail('地圖上找不到房子 prefab');
    else if (house.ratio < 0.8) t.fail(`${house.prefab} 後面找不到能蓋住掉落物的格子 ${JSON.stringify(house)}`);
    else
    {
        t.check(`${house.prefab} 擋視線(isBlock)：正前方 los 斷、側面 los 通`, house.block && !house.losFront && house.losSide, JSON.stringify(house));
        const hk = () => t.eval(d => {
            const m = d.game.scene.getScene('GameScene').occlusion._occ.get(window.__house);
            return {k: m?.get(window.__pk)?.k ?? 0};
        });
        await t.eval((d, p) => d.GM.player.updatePos(p), house.front);
        await wait(500);
        const sf = await hk();
        t.check('正前方(被房子擋)：房子後的掉落物不挖洞', sf.k === 0, JSON.stringify(sf));
        await t.eval((d, p) => d.GM.player.updatePos(p), house.side);
        const ss = await until(async () => {const s = await hk(); return {...s, ok: s.k === 1};});
        t.check('側面(看得到)：房子後的掉落物挖洞', ss.ok, JSON.stringify(ss));
        await t.eval(d => window.__pk._remove());
    }

    // 睡在床上(被裝進床的 _shape)：被子蓋住也不挖床
    await t.gotoMap('m_04x05/karen-home');
    const bed = await t.eval(async d => {
        const {coverRatio, samplePts} = await import('/src/core/occlusion.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        const bed = Object.values(gs.gos).find(g => g.hasCap?.('bed'));
        if (!bed) return null;
        p.sleepAt(bed);
        bed.emit(d.GM.REST, p);
        const r = p.getShapeRect();
        window.__bed = bed;
        return {prefab: bed.bb.prefab, ratio: coverRatio(samplePts(p), bed.occSprites()), inBed: p.parentContainer && Phaser.Geom.Rectangle.Overlaps(r, bed.getShapeRect())};
    });
    if (!bed) t.fail('karen-home 找不到床');
    else
    {
        t.check(`睡進 ${bed.prefab}：裝進床裡、框在床上`, bed.inBed, JSON.stringify(bed));
        await wait(500);
        const dug = await t.eval(d => d.game.scene.getScene('GameScene').occlusion._occ.has(window.__bed));
        t.check(`被子蓋住 ${Math.round(bed.ratio * 100)}% 也不挖床(被蓋者在前景容器裡)`, !dug, JSON.stringify({dug}));
    }
});
