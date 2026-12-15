// 釣魚（docs/fishing-plan.md）：池塘 prefab、水面範圍、魚影；node scripts/test/fish.mjs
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
    t.eq('用途 pond、能力 fish', `${r.usage} ${r.caps.join()}`, 'pond fish');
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
});
