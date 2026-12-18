// 釣魚（docs/fishing.md）：m_04x06 用圖塊畫的池塘（water.json lake、Tiled 蓋成 3 條）、水面範圍、魚影、拋竿到釣到；湖泊規則在 water.mjs；node scripts/test/fish.mjs
import {run} from './harness.mjs'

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
    await t.gotoMap('m/m_04x06');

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
    t.eq('左鍵預設動作是釣魚', await ev(`return p.act;`), 'fish');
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
    t.eq('點水面＝拋竿', await ev(`return pl.aimPick({x: P.x, y: P.y + 48});`), true);
    await t.waitFor(d => d.GM.player.sta === 'busy', {what: '拋竿後進入釣魚中'});
    await ev(`w._roll = () => 1;`);     // 這段一定不咬鉤
    const cast = await ev(`return {bob: !!w._angler?.bob, x: w._angler?.x, y: w._angler?.y};`);
    t.check('浮標落在點的位置', cast.bob && cast.x === 54*32 && cast.y === 6*32 + 48, JSON.stringify(cast));
    const tip = await ev(`const a = w._angler, tp = pl.itemTip(a.rod, a.tip), sp = pl.view._held?.[0];
        const b = sp?.getBounds();
        return {tp, b: b && {l: b.left, r: b.right, t: b.top, bt: b.bottom}, line: a.line.active};`);
    const onEdge = ({tp, b}) => tp && b && tp.x > b.l - 1 && tp.x < b.r + 1 && tp.y > b.t - 1 && tp.y < b.bt + 1
        && Math.min(Math.abs(tp.x - b.l), Math.abs(tp.x - b.r), Math.abs(tp.y - b.t), Math.abs(tp.y - b.bt)) < 1.5;
    t.check('釣線從竿頭開始（在竿圖外框的邊上）', tip.line && onEdge(tip), JSON.stringify(tip));
    await new Promise(r => setTimeout(r, 1500));
    t.check('釣魚中回合自己在跑', (await t.eval(d => d.TimeSystem.toTotalMinutes(d.TimeSystem.time))) - t0 >= 3);
    await ev(`pl.busyClick({x: 0, y: 0});`);
    t.check('點畫面＝收竿：回到 idle、浮標拿掉', await ev(`return pl.sta === 'idle' && !w._angler;`));
    await ev(`delete w._roll;`);

    await ev(`pl.removeWeight?.(); pl.pos = {x: P.x - 16 - 32*6, y: P.y + 112 + 32*3}; pl.addWeight?.(); pl.cmd({ent: p, pt: {x: P.x, y: P.y + 48}});`);
    await t.waitFor(d => d.GM.player.sta === 'aim', {what: '走到岸邊進入瞄準'});
    t.check('從遠處點池塘：走到岸邊的互動點才瞄準', await ev(`return map.worldToTile(pl.x, pl.y).join() === '53,9';`));
    await ev(`pl.aimCancel();`);

    // ---- 第 4 步：咬鉤＋拉竿（亂數固定成 0＝一定注意、一定咬）----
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
    t.eq('反應窗內點一下＝拉竿成功', await ev(`return pl.busyClick({x: 0, y: 0}) ?? true;`), true);
    await t.waitFor(d => d.GM.player.sta === 'idle', {what: '釣完回到 idle'});
    t.eq(`包包多一條 ${fishId}`, (await have(fishId)) - n0, 1);
    t.check('那條魚影消失、開始倒數補魚', await ev(`return w.fish.length === 2 && Object.keys(p.pool.at).length === 1 && !w._angler;`));

    await castForce();
    const n1 = await t.eval(d => d.GM.player.queryItem(() => true).length);
    await new Promise(r => setTimeout(r, 2000));
    t.check('沒點：魚跑掉、釣魚結束、沒拿到東西', await ev(`return pl.sta === 'idle' && w.fish.length === 2;`)
        && n1 === await t.eval(d => d.GM.player.queryItem(() => true).length));
    await ev(`delete w._roll;`);

    await t.gotoMap('m/m_04x06');
    t.check('存讀檔：還是 2 條、倒數留著', await ev(`return p.pool.count === 2 && Object.keys(p.pool.at).length === 1;`));
    await t.eval(d => d.TimeSystem.inc(121));
    t.check('過了再生週期：補回 3 條、停止倒數', await ev(`return p.pool.count === 3 && !Object.keys(p.pool.at).length;`));
});
