// 水流動（docs/fishing.md「水流動」）：流向規則、範本數字、水面的圖會動／漣漪看得到、填平截斷、釣魚跟划船的漣漪、除錯指令；node scripts/test/flow.mjs（SHOT=檔.png 截圖、GPU=1 用顯示卡量幀率）
import {run} from './harness.mjs'
import {testMap, useMap} from './watermap.mjs'
import {flowExits, flowField} from '../../src/data/flowdata.js'
import {waterDef, assignLakes, checkWaters} from '../../src/data/waterdata.js'

const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
const rect = (x0, y0, w, h) => Array.from({length: w*h}, (_, i) => `${x0 + i%w},${y0 + Math.floor(i/w)}`);
const r1 = v => v && v.map(n => Math.round(n*10)/10 + 0).join('/');

const PRE = `const gs = d.game.scene.getScene('GameScene'), map = gs.map, pl = d.GM.player, S = gs.waterSurf;
    const at = (x, y) => map.tileToWorld(x, y);
    const cell = (x, y) => d.objs().find(g => g.usage === 'pool' && map.worldToTile(g.x, g.y + 16).join() === x + ',' + y);
    const stand = (x, y) => {pl.removeWeight(); const p = at(x, y); pl.x = p.x; pl.y = p.y; pl.addWeight(); pl.updateDepth();};
    const flow = (x, y) => {const p = at(x, y); return S.flowAt(p.x, p.y).map(n => Math.round(n)).join('/');};
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const look = (x, y) => {const c = gs.cameras.main; c.stopFollow(); c.centerOn(x*32, y*32);};
    const snap = (x, y, w, h) => new Promise(r => {const c = gs.cameras.main, v = c.worldView; d.game.renderer.snapshotArea(Math.round((x*32 - v.x)*c.zoom), Math.round((y*32 - v.y)*c.zoom), w*32, h*32, img => {
        const cv = document.createElement('canvas'); cv.width = w*32; cv.height = h*32; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); r(g.getImageData(0, 0, w*32, h*32).data);});});
    const diff = (a, b) => {let n = 0; for(let i = 0; i < a.length; i += 4) {if(Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]) > 24) {n++;}} return n / (a.length/4);};`;

run('水流動', async t => {
    // ---- 流向（純函式）----
    const go = (keys, flow, now = keys, w = 50, h = 50) => flowField(now, flowExits(keys, flow, w, h), flow);
    const down = [...rect(0, 0, 1, 6), ...rect(1, 5, 6, 1)];       // 往下再右轉
    const L = go(down, 'e');
    t.eq('L 形：上面往下、右邊往右、轉角斜的', [r1(L['0,1']), r1(L['5,5']), L['0,5'].every(v => v > 0.3)].join(' '), '0/1 1/0 true');
    t.check('每格都是單位長', Object.values(L).every(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-6));
    t.eq('反過來（flow n）：往上流出去', r1(go(down, 'n')['3,5']), '-1/0');
    t.eq('出口：有貼地圖邊的只算貼邊的', flowExits([...rect(40, 3, 10, 1), '48,9'], 'e', 50, 50).join(' '), '49,3');
    t.eq('出口：沒貼邊＝最靠那邊的一排', flowExits(rect(5, 5, 4, 2), 's', 50, 50).join(' '), '5,6 6,6 7,6 8,6');
    const wide = go([...rect(0, 0, 4, 12), ...rect(4, 8, 12, 4)], 'e');
    t.check('寬河的直段直直往下、不斜撞內側的岸', [0, 1, 2, 3].every(x => wide[`${x},3`][1] > 0.98), [0, 3].map(x => r1(wide[`${x},3`])).join(' '));
    const t0 = performance.now(); go(rect(0, 0, 100, 12), 'e', undefined, 100, 100);
    const ms = performance.now() - t0;
    t.check('1200 格的河算得快（< 150ms）', ms < 150, `${ms.toFixed(0)}ms`);
    const ring = rect(0, 0, 7, 5).filter(k => !['2,2', '3,2', '4,2'].includes(k)), isl = go(ring, 'e');
    t.check('繞過島：每格都流得出去', ring.every(k => isl[k]) && isl['1,2'][0] >= 0);
    const line = rect(0, 0, 10, 1), cut = go(line, 'e', line.filter(k => k !== '5,0'));
    t.eq('截斷：下游照流、上游變靜水（不會自己變出新出口）', [r1(cut['7,0']), cut['3,0']].join(), '1/0,');
    const by = go(line, 'e', [...line.filter(k => k !== '5,0'), '4,1', '5,1', '6,1']);
    t.check('旁邊挖通繞過去：上游又會流', by['2,0'][0] > 0.95);
    t.eq('沒寫或亂寫 flow＝沒有出口', [flowExits(line, undefined, 9, 9).length, flowExits(line, 'x', 9, 9).length].join(), '0,0');

    // ---- 資料 ----
    const tpl = {r: {fish: [], speed: 12, wave: 1, shine: 0.2}};
    t.eq('水面數字：Tiled 蓋掉範本、0 照字面', JSON.stringify((({flow, speed, wave, shine}) => ({flow, speed, wave, shine}))(waterDef({water: 'r', flow: 'e', speed: 30, wave: 0}, tpl))), '{"flow":"e","speed":30,"wave":0,"shine":0.2}');
    t.eq('水面數字：沒寫＝照範本', JSON.stringify((({speed, wave, shine}) => ({speed, wave, shine}))(waterDef({water: 'r'}, {r: {speed: 12, wave: 1.5}}))), '{"speed":12,"wave":1.5}');
    t.eq('flow 亂寫＝警告、當成不流', JSON.stringify((({issues, lakes}) => [issues[0].level, lakes[1].flow ?? null])(assignLakes(['0,0'], [{id: 1, tx: 0, ty: 0, props: {water: 'r', flow: 'up'}}], tpl))), '["warn",null]');
    t.eq('water.json 數字亂寫會報', checkWaters({a: {speed: -1, wave: 'x', shine: 0.1}}, {}).length, 2);

    // ---- 遊戲：彎河（10,10 往下、右轉流出）、湖（30,10 6×6）、大湖（60,60 30×20）----
    await useMap(t.page, testMap([[10, 8, 3, 8], [13, 13, 9, 3], [30, 10, 6, 6], [60, 60, 30, 20]], [
        {tx: 11, ty: 9, props: {water: 'river', flow: 'e'}}, {tx: 31, ty: 11, props: {water: 'lake'}}, {tx: 70, ty: 70, props: {water: 'lake'}}]));
    const ev = (body, ...args) => t.eval(new AsyncFn('d', '...args', `${PRE}\n${body}`), ...args);
    const bad = [];
    t.page.on('console', m => {if (/WebGL|shader|GL_/i.test(m.text()) && /error|invalid/i.test(m.text())) bad.push(m.text());});
    await t.newGame();
    await t.gotoMap('m/m_00_01');

    t.eq('河往下、右轉往右；湖、陸地不流', await ev(`return [flow(11,9), flow(19,14), flow(32,12), flow(5,5)].join(' ');`), '1/12 12/0 0/0 0/0');
    t.eq('水格換成會動的 pipeline', await ev(`return cell(11,9).partsWhere(() => true)[0].list[0].pipeline.name;`), 'Water');
    await ev(`d.TimeSystem.inc?.(0); stand(25, 20); look(22, 14); await wait(600);`);
    const move = await ev(`const a = await snap(15, 14, 4, 1), l = await snap(32, 12, 2, 2), g = await snap(24, 14, 1, 1); await wait(1200);
        return [diff(a, await snap(15, 14, 4, 1)), diff(l, await snap(32, 12, 2, 2)), diff(g, await snap(24, 14, 1, 1))];`);
    t.check('河、湖的畫面會動，旁邊的地不動', move[0] > 0.1 && move[1] > 0.03 && move[2] === 0, move.map(n => n.toFixed(3)).join());
    const still = await ev(`const a = await snap(13, 13, 8, 1), px = (i) => [a[i*4], a[i*4+1], a[i*4+2]]; return [...px(40), ...px(40 + 256*20)];`);
    t.check('北岸還是坑壁的顏色、水呈清澈綠色', still[0] > still[2] && still[4]>still[3] && still[4]>still[5], still.join());
    if (process.env.SHOT) await t.page.screenshot({path: process.env.SHOT});

    // ---- 漣漪 ----
    const rip = await ev(`const p = at(32, 12), before = await snap(31, 11, 3, 3); const t0 = performance.now(); S.ripple(p.x, p.y, 30); await wait(500);
        const n = S.ripples.length, during = await snap(31, 11, 3, 3); await wait(5000); return [n, S.ripples.length, diff(before, during)];`);
    t.check('漣漪：出現、畫得出來、時間到消失', rip[0] === 1 && rip[1] === 0 && rip[2] > 0.05, rip.join());
    t.eq('漣漪最多 16 圈，蓋掉最舊的', await ev(`for(let i = 0; i < 20; i++) {S.ripple(i, 0, 9);} const r = [S.ripples.length, S.ripples[0].x]; S._rips.length = 0; return r.join();`), '16,4');
    t.check('河上的漣漪往下游漂', await ev(`const p = at(16, 14); S.ripple(p.x, p.y, 30); const r = S.ripples[0]; S._update(0, 500); return r.x - p.x > 4 && Math.abs(r.y - p.y) < 1;`));
    if (process.env.SHOT)
    {
        await ev(`S._rips.length = 0; const p = at(32, 12), q = at(17, 14); const R = d.GM.RIPPLE; S.ripple(p.x, p.y, R.BIG); S.ripple(q.x, q.y, R.BOAT); S._rips[0].age = 0.4; S._rips[1].age = 0.4;`);
        await t.page.screenshot({path: process.env.SHOT.replace('.png', '-ripple.png')});
        await ev(`d.TimeSystem.inc(16*60); await wait(400); S.ripple(at(32,12).x, at(32,12).y, 42); S._rips.at(-1).age = 0.4; gs._tl = gs.lights.addLight(at(29,13).x, at(29,13).y, 170, 0xffaa44, 3);`);
        await t.page.screenshot({path: process.env.SHOT.replace('.png', '-night.png')});
        await ev(`gs.lights.removeLight(gs._tl); d.TimeSystem.inc(8*60);`);
    }

    // ---- 釣魚、划船 ----
    await t.give('fishing_rod', 1);
    t.check('拋竿：浮標落水起漣漪', await ev(`stand(29, 12); const log = []; const f = S.ripple.bind(S); S.ripple = (...a) => {log.push(a); f(...a);}; const w = cell(31, 12).pool.water, p = at(31, 12);
        w._roll = () => 1; w.start(pl); pl.aimPick(p); for(let i = 0; i < 40 && !log.length; i++) {await wait(200);} pl.stopBusy('cancel'); S.ripple = f; for(let i = 0; i < 60 && pl.sta !== 'idle'; i++) {await wait(100);}
        return log.some(([x, y, s]) => Math.hypot(x - p.x, y - p.y) < 2 && s === d.GM.RIPPLE.BIG);`));
    t.eq('划船：每走 16px 留一圈、停著沒有、傳送不算', await ev(`S._rips.length = 0; const b = map.addRuntime('boat', at(30, 12).x, at(30, 12).y + 16, {prefab: 'boat-01'}); stand(29, 12); await pl.sail(b);
        const sail = pl.coms?.sail ?? pl._coms?.sail; await wait(300); S._rips.length = 0; const out = [pl.sailing];
        const y = b.y, n = () => S.ripples.length; sail._wake(); out.push(n()); b.y = y + 17; sail._wake(); out.push(n()); b.y = y + 25; sail._wake(); out.push(n()); b.y = y + 400; sail._wake(); out.push(n()); b.y = y; sail._wake(); return out.join();`), 'true,0,1,1,1');
    await ev(`stand(25, 20);`);

    // ---- 填平、除錯指令、離開再回來 ----
    t.eq('填平一整排：上游變靜水、下游照流', await ev(`for(const y of [13, 14, 15]) {cell(16, y)._remove(); } gs._pools.list; return [flow(11,9), flow(14,14), flow(20,14)].join(' ');`), '0/0 0/0 12/0');
    t.eq('除錯指令 water：馬上改、reset 還原', await ev(`const D = d.Ui.get(d.UI.TAG.DEBUGER); D.show(); await wait(200); D.process('water speed 40'); const a = flow(20,14); D.process('water reset'); D.close(); return [a, flow(20,14)].join(' ');`), '40/0 12/0');
    const DBG = `const D = d.Ui.get(d.UI.TAG.DEBUGER); if(!D.isOpen) {D.show(); await wait(200);} const run = async (c) => {D._area.setText(''); D.process(c); await wait(150); return D._area.text.split('\\n').slice(1).filter(Boolean);};
        const form = async (k) => {D._cmd = 'water'; (D._vals.water ??= {}).k = k; D.buildParams(); await wait(50); return D._inputs.n?.getValue();};`;
    const rows = await ev(`${DBG} return run('water');`);
    t.check('water：每片水一行、近的在前、湖不流動、河列三個數字', rows.length === 3 && /^river（\d+ 格）　流速 12　扭動 1.5　亮紋 0.2$/.test(rows.find(r => r.startsWith('river'))) && /不流動　扭動 1.5　亮紋 0.15/.test(rows[2])
        && rows.map(r => +r.match(/（(\d+)/)[1]).every((n, i, a) => !i || n >= a[i-1]), rows.join(' | '));
    t.eq('數字欄帶入目前的值；查詢沒有數字欄', await ev(`${DBG} return [await form('speed'), await form('wave'), await form('shine'), await form('?') ?? '-'].join();`), '12,1.5,0.2,-');
    const over = await ev(`${DBG} await form('speed'); const r = await run('water speed 30'); const n = D._inputs.n.getValue(); const back = await run('water reset'); return {r, n, after: D._inputs.n.getValue(), back};`);
    t.check('改了：標黃附原值、湖還是不流動；數字欄跟著變', over.r.some(r => r.includes('[color=yellow]流速 30（原 12）[/color]')) && over.r.filter(r => r.includes('不流動')).length === 2 && over.n === '30', JSON.stringify(over.r));
    t.check('reset：數字欄跟清單都回原值', over.after === '12' && !over.back.some(r => r.includes('原 ')), JSON.stringify(over.back));
    t.eq('超過上限＝顯示真正用的值', await ev(`${DBG} const r = await run('water speed 200'); await run('water reset'); return r.some(e => e.includes('流速 96（原 12）'));`), true);
    t.eq('關掉、走近湖再開：數字欄換成湖的', await ev(`${DBG} await form('shine'); D.close(); stand(29, 12); D.show(); await wait(200); const n = D._inputs.n.getValue(); D.close(); stand(25, 20); return n;`), '0.15');
    t.check('挖的水池合成一行「水池」', await ev(`${DBG} for(const x of [24, 27]) {const p = at(x, 22); map.addRuntime('pool', p.x, p.y, {prefab: 'pool-dug'});} await wait(200); const r = await run('water'); D.close(); return r.filter(e => e.startsWith('水池')).length === 1 && r[0].startsWith('水池');`));

    await t.gotoMap('m_00_00/house-02');
    t.eq('沒有水的地圖：water 照樣回話、數字欄帶預設', await ev(`${DBG} const r = await run('water'); const n = await form('speed'); D.close(); return [...r, n].join();`), '這張地圖沒有水,12');
    t.eq('沒有水的地圖：沒有水面', await ev(`return !!gs.waterSurf;`), false);
    await t.gotoMap('m/m_00_01');
    await t.waitFor(d => !!d.game.scene.getScene('GameScene').waterSurf?.map, {what: '水面'});
    t.check('回來還在、漣漪畫得動', await ev(`S.ripple(at(32,12).x, at(32,12).y, 20); await wait(300); return S._flow.size > 0;`));
    t.eq('沒有 WebGL 錯誤', [...bad, await ev(`const gl = d.game.renderer.gl; return gl.getError();`)].join(), '0');

    const fps = await ev(`const run = async (x, y) => {look(x, y); await wait(500); let n = 0; const f = () => n++; gs.events.on('update', f); const t = performance.now(); await wait(2000); gs.events.off('update', f); return n / (performance.now() - t) * 1000;};
        const out = [await run(75, 70), await run(30, 80)]; const pipes = []; const on = cell(60,60).pool.cells.map(c => c.partsWhere(() => true)[0].list[0]); on.forEach(i => i.setPipeline('Light2D')); out.push(await run(75, 70)); on.forEach(i => i.setPipeline('Water')); return out;`);
    console.log(`    每秒畫面：湖上 ${fps[0].toFixed(0)}、空地 ${fps[1].toFixed(0)}、湖上不動的水 ${fps[2].toFixed(0)}（${process.env.GPU ? '顯示卡' : '無頭軟體繪圖'}）`);
});
