// 釣魚（docs/fishing.md）：m_00_01 用圖塊畫的池塘（water.json lake、Tiled 蓋成 3 條）、水面範圍、魚影、拋竿到釣到；湖泊規則在 water.mjs；node scripts/test/fish.mjs
import {run} from './harness.mjs'
import {FishMeter, barSpec} from '../../src/core/fishbar.js'

// 池塘 4×3 格（52～55, 6～8）；P＝水面上緣中間、p＝下排靠岸的一格、w＝這池的 FishWater
const POND = `const P = {x: 54*32, y: 6*32};
              const map = d.game.scene.getScene('GameScene').map;
              const cells = d.objs().filter(o => o.usage === 'pool');
              const p = cells.find(o => map.worldToTile(o.x, o.y + 16).join() === '53,8');
              const w = p?.pool.water;
              const pl = d.GM.player;`;
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;

run('釣魚', async t => {
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${POND}\n${body}`), ...args);
    await t.newGame();
    await t.gotoMap('m/m_00_01');

    t.eq('12 格水合成一池', await ev(`return [cells.length, p.pool.cap, p.caps.join()].join('|');`), '12|12|scoop,pool');
    t.check('可以互動（hover／觀察）', await ev(`return !!p.bb.interactive;`));
    t.check('水面中間在水裡、上面／旁邊不在、圓角不在', await ev(`return p.inWater({x: P.x, y: P.y + 48}) && !p.inWater({x: P.x, y: P.y - 10}) && !p.inWater({x: P.x + 70, y: P.y + 48}) && !p.inWater({x: P.x - 63, y: P.y + 1});`));
    t.check('水面擋路不擋視線、岸邊可以走', await ev(`return map.getWeight({x: P.x - 48, y: P.y + 16}) === 0 && !map.isBlocked(53, 7) && map.isStandable({x: P.x - 48, y: P.y + 112});`));
    const shadows = await ev(`return p.fishShadows;`);
    t.eq('3 條魚影（Tiled 的 count 蓋掉範本）', shadows.length, 3);
    t.check('魚影都是魚種表裡的魚、大小照 item.json', shadows.every(s => ['raw_fish', 'fish_carp', 'fish_catfish'].includes(s.id) && s.size >= 1 && s.size <= 3), JSON.stringify(shadows));
    t.check('魚影都在水面裡', await ev(`return p.fishShadows.every(s => p.inWater(s));`));

    await new Promise(res => setTimeout(res, 4000));
    const after = await ev(`return p.fishShadows;`);
    t.check('過幾秒魚影有在游', after.some((s, i) => Math.hypot(s.x - shadows[i].x, s.y - shadows[i].y) > 2), JSON.stringify(after));
    t.check('游了還在水面裡', await ev(`return p.fishShadows.every(s => p.inWater(s));`));
    t.eq('池塘可以裝水', await ev(`return p._acts[d.GM.FILL] === d.GM.EN;`), true);
    t.eq('觀察：名字、說明、不列養魚狀態', await ev(`return [p.label, p.des, p.poolStatus().length].join('|');`), '水面|水很清，可以裝水、釣魚。|0');

    // ---- 拋竿瞄準 ----
    await ev(`pl.removeWeight?.(); pl.pos = {x: P.x - 16, y: P.y + 112}; pl.addWeight?.();`);
    t.eq('水沒有預設動作（左鍵只走過去）', await ev(`return p.act ?? '-';`), '-');
    await ev(`await p.aEmit('fish', pl);`);
    t.eq('沒有魚竿：不會進入瞄準', await ev(`return pl.sta;`), 'idle');

    await t.give('fishing_rod');
    await ev(`await p.aEmit('fish', pl);`);
    t.eq('有魚竿：進入瞄準', await ev(`return pl.sta;`), 'aim');
    t.check('瞄準範圍 4 格：遠的點不在範圍', await ev(`return pl.aimInRange({x: P.x, y: P.y + 48}) && !pl.aimInRange({x: pl.x + 200, y: pl.y});`));
    t.eq('點岸上（不是水）拋不出去', await ev(`return pl.aimPick({x: P.x - 16, y: P.y + 140});`), false);
    t.eq('右鍵取消：回到 idle', await ev(`pl.aimCancel(); return pl.sta;`), 'idle');

    await ev(`await p.aEmit('fish', pl);`);
    const t0 = await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
    // 拋竿：每幀記 操作狀態、浮標離落點多遠、有沒有排到角色前面
    const REC = `const log = [], rec = () => {const f = w._angler; log.push({sta: pl.sta, run: !!pl.ctx.root.view.wrist && pl.view.wrist.angle, bob: f?.bob && {x: f.bob.x, y: f.bob.y}, air: f?.air?.depth, prize: f?.prize && {x: f.prize.x, y: f.prize.y, a: f.prize.angle, k: f.prize.texture.key, s: f.prize.scale}});};
        gs.events.on('postupdate', rec);
        const until = async ok => {for(let i = 0; i < 200 && !ok(); i++) {await new Promise(r => setTimeout(r, 50));} gs.events.off('postupdate', rec);};`;
    const gsOf = `const gs = d.game.scene.getScene('GameScene');`;
    const fly = await ev(`${gsOf}${REC}
        const ok = pl.aimPick({x: P.x, y: P.y + 48}), sta = pl.sta, early = !!w._angler.bob;
        w._roll = () => 1;
        await until(() => pl.sta === 'busy');
        const air = log.filter(l => l.air), y0 = air[0]?.bob.y;
        return {ok, sta, early, locked: log.every(l => l.sta === 'action' || l.sta === 'busy'), n: air.length, front: air.every(l => l.air > pl.depth),
            far: air.length && Math.hypot(air[0].bob.x - P.x, air[0].bob.y - P.y - 48), up: Math.min(...air.map(l => l.bob.y)) < y0, back: Math.min(...log.map(l => l.run))};`);
    t.check('點水面＝拋竿：馬上鎖住操作、浮標還沒出現', fly.ok && fly.sta === 'action' && !fly.early && fly.locked, JSON.stringify(fly));
    t.check('先往後舉竿，浮標從竿頭拋物線飛到落點（在角色前面）', fly.back < -120 && fly.n > 3 && fly.front && fly.far > 30 && fly.up, JSON.stringify(fly));
    await t.waitFor(d => d.GM.player.sta === 'busy', {what: '拋竿後進入釣魚中'});
    await ev(`w._roll = () => 1;`);     // 這段一定不咬鉤
    const cast = await ev(`return {bob: !!w._angler?.bob, x: w._angler?.x, y: w._angler?.y};`);
    t.check('浮標落在點的位置', cast.bob && cast.x === 54*32 && cast.y === 6*32 + 48, JSON.stringify(cast));
    const pose = await ev(`const out = [], a = () => pl.view.wrist.angle, sleep = ms => new Promise(r => setTimeout(r, ms));
        await sleep(400); for(let i = 0; i < 20; i++) {out.push(a()); await sleep(60);}
        w._angler.nib = d.game.scene.getScene('GameScene').time.now; let nib = -999; for(let i = 0; i < 15; i++) {nib = Math.max(nib, a()); await sleep(16);}
        return {min: Math.min(...out), max: Math.max(...out), nib};`);
    t.check('等魚：停在持竿姿勢微微晃，試探時往下點一下', pose.min >= -36.6 && pose.max <= -33.4 && pose.max - pose.min > 0.3 && pose.nib > pose.max + 1, JSON.stringify(pose));
    const tip = await ev(`const a = w._angler, tp = pl.itemTip(a.rod, a.tip), sp = pl.view._held?.[0];
        const b = sp?.getBounds();
        return {tp, b: b && {l: b.left, r: b.right, t: b.top, bt: b.bottom}, line: a.line.active};`);
    const onEdge = ({tp, b}) => tp && b && tp.x > b.l - 1 && tp.x < b.r + 1 && tp.y > b.t - 1 && tp.y < b.bt + 1
        && Math.min(Math.abs(tp.x - b.l), Math.abs(tp.x - b.r), Math.abs(tp.y - b.t), Math.abs(tp.y - b.bt)) < 1.5;
    t.check('釣線從竿頭開始（在竿圖外框的邊上）', tip.line && onEdge(tip), JSON.stringify(tip));
    await new Promise(r => setTimeout(r, 800));
    t.check('釣魚中回合自己在跑', (await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time))) - t0 >= 3);
    const reel = await ev(`${gsOf}${REC}
        pl.busyClick({x: 0, y: 0}); const sta = pl.sta; await until(() => pl.sta === 'idle');
        return {sta, fish: log.some(l => l.prize), air: log.filter(l => l.air).length, left: !!w._angler, held: !!pl.view._held, n: w.fish.length, a: pl.view.wrist.angle};`);
    t.check('點畫面＝收竿：鎖住、浮標飛回來、線上沒魚，收完回到 idle、魚竿放下', reel.sta === 'action' && reel.air > 2 && !reel.fish && !reel.left && !reel.held && reel.n === 3, JSON.stringify(reel));
    t.eq('手回到平常的姿勢', await ev(`return Math.round(pl.view.wrist.angle - pl.view.wrist.pivot.a);`), 0);

    // 受傷＝馬上中斷（拋竿中、等魚中）
    for (const [what, when] of [['拋竿中', 'action'], ['等魚中', 'busy']])
    {
        t.eq(`${what}受傷：馬上收掉`, await ev(`await p.aEmit('fish', pl); pl.aimPick({x: P.x, y: P.y + 48});
            for(let i = 0; i < 100 && pl.sta !== '${when}'; i++) {await new Promise(r => setTimeout(r, 50));}
            const a = pl.sta; pl.emit(d.GM.EVT.DAMAGE, {}); return [a, pl.sta, !!w._angler, !!pl.view._held].join();`), `${when},idle,false,false`);
        await new Promise(r => setTimeout(r, 900));
        t.eq('　之後沒有殘留', await ev(`return [pl.sta, !!w._angler, w._top.list.length].join();`), 'idle,false,0');
    }
    await ev(`delete w._roll;`);

    await ev(`pl.removeWeight?.(); pl.pos = {x: P.x - 16 - 32*6, y: P.y + 112 + 32*3}; pl.addWeight?.(); pl.cmd({ent: p, act: 'fish'});`);
    await t.waitFor(d => d.GM.player.sta === 'aim', {what: '走到岸邊進入瞄準'});
    t.check('從遠處點池塘：走到岸邊的互動點才瞄準', await ev(`return map.worldToTile(pl.x, pl.y).join() === '53,9';`));
    await ev(`pl.aimCancel();`);

    // 已經在水邊：不管點哪一格水，原地馬上瞄準
    const here = (x, y, cx, cy) => ev(`pl.removeWeight(); pl.pos = map.tileToWorld(${x}, ${y}); pl.addWeight(); const c = cells.find(o => map.worldToTile(o.x, o.y + 16).join() === '${cx},${cy}');
        pl.cmd({ent: c, act: 'fish'}); await new Promise(r => setTimeout(r, 0)); const r = [pl.sta, map.worldToTile(pl.x, pl.y).join()].join('|'); pl.aimCancel(); return r;`);
    t.eq('站在水邊點對岸的水：原地顯示範圍', await here(53, 9, 55, 6), 'aim|53,9');
    t.eq('斜角貼著水也算水邊', await here(51, 9, 54, 7), 'aim|51,9');
    t.eq('離水一格：還是先走過去', await here(53, 10, 53, 8), 'moving|53,10');
    await t.waitFor(d => d.GM.player.sta === 'aim', {what: '走到水邊進入瞄準'});
    await ev(`pl.aimCancel();`);
    t.eq('左鍵點水：走到岸邊、不瞄準', await ev(`pl.removeWeight(); pl.pos = map.tileToWorld(53, 12); pl.addWeight(); pl.cmd({ent: p});
        for(let i = 0; i < 100 && map.worldToTile(pl.x, pl.y).join() !== '53,9'; i++) {await new Promise(r => setTimeout(r, 50));}
        await new Promise(r => setTimeout(r, 400)); return [pl.sta, map.worldToTile(pl.x, pl.y).join()].join('|');`), 'idle|53,9');

    // ---- 第 4 步：咬鉤＋拉竿（亂數固定成 0＝一定注意、一定咬）----
    // 點 ❗ 叫出 bar，把浮標擺到 pos(0～1)、過了開頭不算的那段；之後同一段程式裡點＝照這個位置算
    const BAR = `const bar = async pos => {pl.busyClick({x: 0, y: 0}); for(let i = 0; i < 100 && !w._angler?.bar; i++) {await new Promise(r => setTimeout(r, 10));}
        const b = w._angler.bar; b.meter.t = 300; b.meter.pos = pos; return b;};`;
    const castForce = async () => {
        await ev(`pl.removeWeight?.(); pl.pos = {x: P.x - 16, y: P.y + 112}; pl.addWeight?.(); await p.aEmit('fish', pl); pl.aimPick({x: P.x, y: P.y + 48});`);
        await t.waitFor(d => d.GM.player.sta === 'busy', {what: '拋竿'});
        await ev(`w._roll = () => 0;
                  const f = w._angler; w._shadows[0].g.setPosition(f.x + 20, f.y);`);
        await t.waitFor(new Function('d', `${POND} return !!w?._angler?.biting;`), {what: '咬鉤'});
    };
    const have = (id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + (i.count ?? 1), 0), id);

    await castForce();
    const fishId = await ev(`return w._angler.fish.s.id;`);
    t.check('咬鉤：回合停住', await (async () => {
        const a = await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
        await new Promise(r => setTimeout(r, 400));
        return a === await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
    })());
    const n0 = await have(fishId);
    t.check('咬鉤：竿子往下沉', await ev(`await new Promise(r => setTimeout(r, 200)); return pl.view.wrist.angle;`) > -27);
    const grace = await ev(`pl.busyClick({x: 0, y: 0}); for(let i = 0; i < 100 && !w._angler.bar; i++) {await new Promise(r => setTimeout(r, 10));}
        const b = w._angler.bar, g = b._g; b.meter.t = 0; b.meter.pos = 0; pl.busyClick({x: 0, y: 0}); const early = !!b.done;
        const a = b.meter.t, w0 = b.meter.width; await new Promise(r => setTimeout(r, 300));
        return {early, moved: b.meter.pos > 0, shrink: b.meter.width < w0, dx: Math.abs(g.x - pl.x), dy: pl.y - g.y, sta: pl.sta};`);
    t.check('點 ❗：頭上出現 bar，浮標在跑、有效區在縮、剛出現時點了不算', !grace.early && grace.moved && grace.shrink && grace.dx < 40 && grace.dy > 40 && grace.dy < 80 && grace.sta === 'busy', JSON.stringify(grace));
    if (process.env.SHOT) {await t.page.screenshot({path: process.env.SHOT});}
    const pull = await ev(`${gsOf}${REC}
        const cnt = () => pl.queryItem(i => i.id === '${fishId}').reduce((s, i) => s + (i.count ?? 1), 0), msg = [], on = (...a) => msg.push(a[0]), n = cnt();
        gs.events.on('msg', on);
        const b = w._angler.bar; b.meter.t = 300; b.meter.pos = 0.5; pl.busyClick({x: 0, y: 0});
        await new Promise(r => setTimeout(r, 0));
        const now = [cnt() - n, msg.length].join();
        await until(() => pl.sta === 'idle');
        gs.events.off('msg', on);
        const ps = log.filter(l => l.prize).map(l => l.prize), it = d.DB.item('${fishId}');
        return {now, n: ps.length, key: ps[0]?.k === it.equip.sprite.split(':')[0], s: ps[0] && +(ps[0].s / it.equip.scale).toFixed(2), size: it.fish.size, locked: log.filter(l => l.prize).every(l => l.sta === 'action'),
            from: ps[0] && Math.hypot(ps[0].x - P.x, ps[0].y - P.y - 48), top: Math.min(...ps.map(q => q.y)), y: pl.y, msg: msg.length, left: gs.children.list.filter(o => o === w._angler?.air).length};`);
    t.eq('拉竿成功那一刻魚就在包包、訊息還沒跳', pull.now, '1,0');
    t.check('收竿：線上掛著那種魚的圖（大小照體型），從水面甩到身前，鎖住操作', pull.n > 10 && pull.key && pull.s === 0.75 + 0.25*pull.size && pull.locked && pull.top < pull.y - 10, JSON.stringify(pull));
    t.check('魚到手才跳訊息', pull.msg >= 1, JSON.stringify(pull));
    t.eq(`包包多一條 ${fishId}`, (await have(fishId)) - n0, 1);
    t.check('那條魚影消失、開始倒數補魚', await ev(`return w.fish.length === 2 && Object.keys(p.pool.at).length === 1 && !w._angler;`));

    // 包包滿了：魚掉在腳邊；收竿中受傷：魚還是拿到
    await ev(`p.pool.add('raw_fish', null, w.fish[0].lake);`);
    await castForce();
    const full = await ev(`${BAR} const drops = () => d.objs().filter(o => o.content?.id).length, n = drops(), old = pl.receive; pl.receive = it => it.count;
        await bar(0.5); pl.busyClick({x: 0, y: 0}); for(let i = 0; i < 40 && pl.sta !== 'action'; i++) {await new Promise(r => setTimeout(r, 50));} const mid = [pl.sta, drops() - n].join();
        pl.emit(d.GM.EVT.DAMAGE, {}); pl.receive = old; return [mid, pl.sta, drops() - n, !!w._angler].join();`);
    t.eq('包包滿＋收竿中受傷：馬上中斷、魚掉在腳邊', full, 'action,0,idle,1,false');

    // 點歪、縮完＝跑掉；bar 出現時受傷＝中斷；規則的數字
    const lose = async (how) => {
        await ev(`while(w.fish.length < 2) {p.pool.add('raw_fish', null, w.fish[0].lake);}`);
        await castForce();
        return ev(`${BAR} const cnt = () => pl.queryItem(i => d.DB.item(i.id).fish).reduce((s, i) => s + (i.count ?? 1), 0), n = cnt(), m = w.fish.length, b = await bar(0.02);
            ${how} for(let i = 0; i < 100 && pl.sta !== 'idle'; i++) {await new Promise(r => setTimeout(r, 50));}
            return [String(b.ok), cnt() - n, w.fish.length - m, pl.sta, !!w._angler, !!b._g.scene].join();`);
    };
    t.eq('點歪：魚跑掉', await lose(`pl.busyClick({x: 0, y: 0});`), 'false,0,0,idle,false,false');
    t.eq('有效區縮到 0：魚跑掉', await lose(`b.meter.t = b.meter.spec.time - 1;`), 'false,0,0,idle,false,false');
    t.eq('bar 出現時受傷：中斷、沒有殘留', await lose(`pl.emit(d.GM.EVT.DAMAGE, {});`), 'null,0,0,idle,false,false');
    t.eq('bar 出現時右鍵：收竿', await lose(`pl.stopBusy('cancel');`), 'null,0,0,idle,false,false');
    const m = new FishMeter({zone: 0.4, time: 2000, sweep: 500, wild: 0.6}, 1), seen = [];
    for (let i = 0; i < 120; i++) {m.step(16); seen.push(m.pos);}
    t.check('浮標跑得到兩端、不會跑出去', Math.min(...seen) >= 0 && Math.max(...seen) <= 1 && Math.max(...seen) > 0.95 && Math.min(...seen.slice(40)) < 0.05);
    t.eq('魚竿倍率、幸運加大有效區，不超過 80%', [barSpec({zone: 0.4}, null, 5), barSpec({zone: 0.4}, {zone: 1.5}, 5), barSpec({zone: 0.4}, null, 15), barSpec({zone: 0.7}, {zone: 2}, 5)].map(s => +s.zone.toFixed(2)).join(), '0.4,0.6,0.52,0.8');
    await ev(`while(w.fish.length > 2) {w.remove(w.fish[0]);}`);

    await castForce();
    const n1 = await t.eval(d => d.GM.player.queryItem(() => true).length);
    const flee = await ev(`const g = w._angler.fish.s.g, f = {x: w._angler.x, y: w._angler.y}, real = w._flee;
        let a = null; w._flee = function(...args) {a = {x: g.x, y: g.y}; return real.apply(this, args);};
        for(let i = 0; i < 100 && !a; i++) {await new Promise(r => setTimeout(r, 50));}
        delete w._flee;
        const t0 = gsNow(); let max = 0, wet = true;
        function gsNow() {return d.game.scene.getScene('GameScene').time.now;}
        while(a && gsNow() - t0 < 550) {max = Math.max(max, Math.hypot(g.x - a.x, g.y - a.y)); wet &&= p.inWater(g); await new Promise(r => setTimeout(r, 16));}
        return {ran: !!a, max, wet, near: a && Math.hypot(a.x - f.x, a.y - f.y)};`);
    t.check('魚跑掉：只竄一小段（60px 內）、還在水裡', flee.ran && flee.max > 15 && flee.max <= 60.5 && flee.wet, JSON.stringify(flee));
    const pts = await ev(`const out = {far: 0, dry: 0, toward: 0, none: 0, full: 0};
        for(let i = 0; i < 500; i++) {
            const g = w._randPt(), b = w._randPt(), q = w._fleePt(g, b);
            if(!q) {out.none++; continue;}
            const L = Math.hypot(q.x - g.x, q.y - g.y);
            if(L > 60.01) {out.far++;} if(L >= 50) {out.full++;} if(!p.inWater(q)) {out.dry++;}
            if((q.x - g.x)*(g.x - b.x) + (q.y - g.y)*(g.y - b.y) < 0) {out.toward++;}
        }
        return out;`);
    t.check('逃跑落點：不超過 60px、不上岸、不往浮標游', !pts.far && !pts.dry && !pts.toward && pts.full > 50, JSON.stringify(pts));
    await t.waitFor(d => d.GM.player.sta === 'idle', {what: '魚跑掉後收竿'});
    t.check('沒點：魚跑掉、釣魚結束、沒拿到東西', await ev(`return pl.sta === 'idle' && w.fish.length === 2;`)
        && n1 === await t.eval(d => d.GM.player.queryItem(() => true).length));
    await ev(`delete w._roll;`);

    await t.gotoMap('m/m_00_01');
    t.check('存讀檔：還是 2 條、倒數留著', await ev(`return p.pool.count === 2 && Object.keys(p.pool.at).length === 1;`));
    await t.eval(d => d.TimeSystem.inc(121));
    t.check('過了再生週期：補回 3 條、停止倒數', await ev(`return p.pool.count === 3 && !Object.keys(p.pool.at).length;`));
});
