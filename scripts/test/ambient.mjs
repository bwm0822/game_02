// 環境光由地圖決定：ambient 屬性優先、indoor:true 固定全亮、室外照時間 lutAmbient
import {run} from './harness.mjs'

run('ambient', async t => {
    await t.newGame();
    const amb = () => t.eval(d => {const c = d.game.scene.getScene('GameScene').lights.ambientColor; return [c.r, c.g, c.b].map(v => Math.round(v * 255)).join();});
    const night = () => t.eval(async d => {
        const {default: TS} = await import('/src/systems/time.js');
        TS.time.h = 22;
        TS.emit(0);
    });

    await t.gotoMap('m/m_04x05');
    await night();
    t.eq('室外：照時間（22 點偏暗）', await amb(), '102,102,102');

    await t.gotoMap('m_04x05/house-01');
    t.eq('室內 indoor：全亮', await amb(), '255,255,255');
    await night();
    t.eq('室內 indoor：晚上還是全亮', await amb(), '255,255,255');
});
