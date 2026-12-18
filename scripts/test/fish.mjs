// 釣魚（docs/fishing.md）：池塘 prefab、水面範圍、魚影；node scripts/test/fish.mjs
import {run} from './harness.mjs'

run('釣魚', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x06');

    const r = await t.eval(d => {
        const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
        if (!p) return null;
        const map = d.game.scene.getScene('GameScene').map;
        return {usage: p.usage, caps: p.caps, x: p.x, y: p.y, interactive: !!p.bb.interactive,
                shadows: p.fishShadows,
                inC: p.inWater({x: p.x, y: p.y + 48}), outTop: p.inWater({x: p.x, y: p.y - 10}), outSide: p.inWater({x: p.x + 70, y: p.y + 48}),
                corner: p.inWater({x: p.x - 63, y: p.y + 1}),
                block: map.getWeight({x: p.x - 48, y: p.y + 16}) >= d.GM.W.BLOCK, shore: map.getWeight({x: p.x - 48, y: p.y + 112}) < d.GM.W.BLOCK,
                pts: p._pts?.length};
    });
    if (!r) return t.fail('m_04x06 上找不到 pond-01');
    t.eq('用途 pond、能力 fish＋scoop（裝水）', `${r.usage} ${r.caps.join()}`, 'pond scoop,fish');
    t.check('錨點在格線交點（水面上緣中間）', r.x % 32 === 0 && r.y % 32 === 0, `${r.x},${r.y}`);
    t.check('可以互動（hover／觀察）', r.interactive);
    t.check('水面中間在水裡、上面／旁邊不在、切角不在', r.inC && !r.outTop && !r.outSide && !r.corner, JSON.stringify(r));
    t.check('水面佔格擋路、岸邊可以走', r.block && r.shore, JSON.stringify(r));
    t.eq('岸邊互動點 14 個', r.pts, 14);
    t.eq('3 條魚影', r.shadows.length, 3);
    const pool = ['raw_fish', 'fish_carp', 'fish_catfish'];
    t.check('魚影都是魚種表裡的魚、大小照 item.json', r.shadows.every(s => pool.includes(s.id) && s.size >= 1 && s.size <= 3), JSON.stringify(r.shadows));
    t.check('魚影都在水面裡', await t.eval(d => {
        const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
        return p.fishShadows.every(s => p.inWater(s));
    }));

    await new Promise(res => setTimeout(res, 4000));
    const moved = await t.eval((d, before) => {
        const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
        return {after: p.fishShadows, inside: p.fishShadows.every(s => p.inWater(s)),
                moved: p.fishShadows.some((s, i) => Math.hypot(s.x - before[i].x, s.y - before[i].y) > 2)};
    }, r.shadows);
    t.check('過幾秒魚影有在游', moved.moved, JSON.stringify(moved));
    t.check('游了還在水面裡', moved.inside, JSON.stringify(moved.after));

    t.check('晚上的鯰魚白天不會出現', await t.eval(d => {
        d.TimeSystem.time.h = 12;
        const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
        const com = p.coms?.fish ?? Object.values(p._coms ?? {}).find(c => c.tag === 'fish');
        const ids = Array.from({length: 200}, () => com._rollSpecies());
        return !ids.includes('fish_catfish') && ids.includes('raw_fish') && ids.includes('fish_carp');
    }));
    t.check('晚上三種都會出現', await t.eval(d => {
        d.TimeSystem.time.h = 22;
        const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
        const com = p.coms?.fish ?? Object.values(p._coms ?? {}).find(c => c.tag === 'fish');
        const ids = new Set(Array.from({length: 300}, () => com._rollSpecies()));
        return ids.size === 3;
    }));

    t.eq('池塘可以裝水', await t.eval(d => d.objs().find(o => o.bb?.prefab === 'pond-01')._acts[d.GM.FILL] === d.GM.EN), true);

    // ---- 第 3 步：拋竿瞄準 ----
    const POND = `const p = d.objs().find(o => o.bb?.prefab === 'pond-01');
                  const com = p.coms?.fish ?? Object.values(p._coms ?? {}).find(c => c.tag === 'fish');
                  const pl = d.GM.player;`;
    const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${POND}\n${body}`), ...args);

    await ev(`pl.removeWeight?.(); pl.pos = {x: p.x - 16, y: p.y + 112}; pl.addWeight?.();`);
    t.eq('左鍵預設動作是釣魚', await ev(`return p.act;`), 'fish');
    await ev(`await p.aEmit('fish', pl);`);
    t.eq('沒有魚竿：不會進入瞄準', await ev(`return pl.sta;`), 'idle');

    await t.give('fishing_rod');
    await ev(`await p.aEmit('fish', pl);`);
    t.eq('有魚竿：進入瞄準', await ev(`return pl.sta;`), 'aim');
    t.check('瞄準範圍 4 格：遠的點不在範圍', await ev(`return pl.aimInRange({x: p.x, y: p.y + 48}) && !pl.aimInRange({x: pl.x + 200, y: pl.y});`));
    t.eq('點岸上（不是水）拋不出去', await ev(`return pl.aimPick({x: p.x - 16, y: p.y + 140});`), false);
    t.eq('右鍵取消：回到 idle', await ev(`pl.aimCancel(); return pl.sta;`), 'idle');

    await ev(`await p.aEmit('fish', pl);`);
    const t0 = await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
    t.eq('點水面＝拋竿', await ev(`return pl.aimPick({x: p.x, y: p.y + 48});`), true);
    await t.waitFor(d => d.GM.player.sta === 'busy', {what: '拋竿後進入釣魚中'});
    await ev(`com.water._roll = () => 1;`);     // 這段一定不咬鉤
    const cast = await ev(`return {bob: !!com.water._angler?.bob, x: com.water._angler?.x, y: com.water._angler?.y};`);
    t.check('浮標落在點的位置', cast.bob && cast.x === 0 && cast.y === 48, JSON.stringify(cast));
    const tip = await ev(`const a = com.water._angler, tp = pl.itemTip(a.rod, a.tip), sp = pl.view._held?.[0];
        const b = sp?.getBounds();
        return {tp, b: b && {l: b.left, r: b.right, t: b.top, bt: b.bottom}, line: a.line.active};`);
    const onEdge = ({tp, b}) => tp && b && tp.x > b.l - 1 && tp.x < b.r + 1 && tp.y > b.t - 1 && tp.y < b.bt + 1
        && Math.min(Math.abs(tp.x - b.l), Math.abs(tp.x - b.r), Math.abs(tp.y - b.t), Math.abs(tp.y - b.bt)) < 1.5;
    t.check('釣線從竿頭開始（在竿圖外框的邊上）', tip.line && onEdge(tip), JSON.stringify(tip));
    await new Promise(r => setTimeout(r, 1500));
    t.check('釣魚中回合自己在跑', (await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time))) - t0 >= 3);
    await ev(`pl.busyClick({x: 0, y: 0});`);
    t.check('點畫面＝收竿：回到 idle、浮標拿掉', await ev(`return pl.sta === 'idle' && !com.water._angler;`));
    await ev(`delete com.water._roll;`);

    await ev(`pl.removeWeight?.(); pl.pos = {x: p.x - 16 - 32*6, y: p.y + 112 + 32*3}; pl.addWeight?.(); pl.cmd({ent: p, pt: {x: p.x, y: p.y + 48}});`);
    await t.waitFor(d => d.GM.player.sta === 'aim', {what: '走到岸邊進入瞄準'});
    t.check('從遠處點池塘：走到岸邊的互動點才瞄準', await ev(`return (p._pts ?? []).some(q => Math.hypot(p.x + q.x - pl.x, p.y + q.y - pl.y) < 2);`));
    await ev(`pl.aimCancel();`);

    // ---- 第 4 步：咬鉤＋拉竿（亂數固定成 0＝一定注意、一定咬）----
    const castForce = async () => {
        await ev(`pl.removeWeight?.(); pl.pos = {x: p.x - 16, y: p.y + 112}; pl.addWeight?.(); await p.aEmit('fish', pl); pl.aimPick({x: p.x, y: p.y + 48});`);
        await t.waitFor(d => d.GM.player.sta === 'busy', {what: '拋竿'});
        await ev(`com.water._roll = () => 0;
                  const f = com.water._angler; com.water._shadows[0].g.setPosition(f.x + 20, f.y);`);
        await t.waitFor(new Function('d', `${POND} return !!com.water._angler?.biting;`), {what: '咬鉤'});
    };
    const have = (id) => t.eval((d, id) => d.GM.player.queryItem(i => i.id === id).reduce((s, i) => s + (i.count ?? 1), 0), id);

    await castForce();
    const fishId = await ev(`return com.water._angler.fish.s.id;`);
    t.check('咬鉤：回合停住', await (async () => {
        const a = await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
        await new Promise(r => setTimeout(r, 400));
        return a === await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time));
    })());
    const n0 = await have(fishId);
    t.eq('反應窗內點一下＝拉竿成功', await ev(`return pl.busyClick({x: 0, y: 0}) ?? true;`), true);
    await t.waitFor(d => d.GM.player.sta === 'idle', {what: '釣完回到 idle'});
    t.eq(`包包多一條 ${fishId}`, (await have(fishId)) - n0, 1);
    t.check('那條魚影消失、排了一筆重生', await ev(`return com.water._shadows.length === 2 && com._respawns.length === 1 && !com.water._angler;`));

    await castForce();
    const n1 = await t.eval(d => d.GM.player.queryItem(() => true).length);
    await new Promise(r => setTimeout(r, 2000));
    t.check('沒點：魚跑掉、釣魚結束、沒拿到東西', await ev(`return pl.sta === 'idle' && com.water._shadows.length === 2;`)
        && n1 === await t.eval(d => d.GM.player.queryItem(() => true).length));
    await ev(`delete com.water._roll;`);

    await t.eval(d => d.game.scene.getScene('GameScene').save());
    await t.gotoMap('m/m_04x06');
    t.check('存讀檔：還是 2 條、重生排程留著', await ev(`return com.water._shadows.length === 2 && com._respawns.length === 1;`));
    await t.eval(d => d.TimeSystem.inc(121));
    t.check('過了重生時間：補回 3 條', await ev(`return com.water._shadows.length === 3 && com._respawns.length === 0;`));
});
