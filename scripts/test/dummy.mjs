// Tiled 放的木樁（role.json type:'dummy'）要建成 Dummy，不是會反擊的 Npc；node scripts/test/dummy.mjs
import {run} from './harness.mjs'

run('Tiled 木樁', async t => {
    await t.newGame();
    await t.gotoMap('m/m_04x05');
    const r = await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene');
        const ds = gs.roles.filter(g => g.id === 'dummy');
        return {n: ds.length, cls: ds.map(g => g.constructor.name), ai: ds.map(g => !!g.coms?.ai || !!g.coms?.AI),
                noCombat: ds.map(g => g.bb.noCombat), uid: ds.map(g => g.uid), pos: ds.map(g => [Math.round(g.x), Math.round(g.y)])};
    });
    t.check('地圖上有木樁', r.n > 0, JSON.stringify(r));
    t.check('建成 Dummy', r.cls.every(c => c === 'Dummy'), JSON.stringify(r));
    t.check('沒有 AI', r.ai.every(a => !a), JSON.stringify(r));
    t.check('noCombat', r.noCombat.every(Boolean), JSON.stringify(r));
    t.check('Tiled uid（不是 runtime）', r.uid.every(u => u !== -1), JSON.stringify(r));
    t.check('錨點在格子中心', r.pos.every(([x, y]) => (x - 16) % 32 === 0 && (y - 16) % 32 === 0), JSON.stringify(r));
});
