// 流星雨的外觀（技能 meteor、core/meteor.js）：施法火光、火球＋影子、落地炸開、閃光／震動／聲音的上限、水面跟屋頂、清乾淨；node scripts/test/meteor.mjs
// SHOT=<資料夾>＝另外把落下、炸開的瞬間存成圖(看外觀用)
import {run} from './harness.mjs'

run('meteor', async t => {
    await t.newGame();
    const r = await t.eval(async d => {
        const {default: Meteors} = await import('/src/core/meteor.js');
        const {default: AudioManager} = await import('/src/manager/audio.js');
        const {default: Dummy} = await import('/src/roles/dummy.js');
        const {GM} = d, p = GM.player, scene = p.scene, map = scene.map, out = {};
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const until = async f => {for (let i = 0; i < 400 && !f(); i++) await sleep(20); return !!f();};
        const free = (x, y) => map.getWeightByTile(x, y) === GM.W.EMPTY && !map.isBlocked(x, y);
        let o;
        for (let y = 1; y < map.map.height - 7 && !o; y++)
            for (let x = 1; x < map.map.width - 7 && !o; x++)
                if (Array.from({length: 49}, (_, i) => free(x + i % 7, y + Math.floor(i / 7))).every(Boolean)) o = [x, y];
        const at = (x, y) => map.tileToWorld(o[0] + x, o[1] + y);
        p.updatePos(at(7, 3));      // 站在範圍外
        const foe = new Dummy(scene, at(3, 3).x, at(3, 3).y).init_runtime({id: 'dummy'});
        const ab = d.DB.ability('meteorshower');
        out.data = [scene.textures.exists(ab.travel.img), !!d.DB.particle(ab.meteor.particle), [ab.meteor.sfxIn, ...ab.meteor.sfxHit].every(k => scene.cache.audio.exists(k))];

        const flames = () => scene.children.list.filter(k => k.meteor);
        const rocks = () => scene.children.list.filter(k => k.texture?.key === ab.travel.img);
        const lights0 = scene.lights.lights.length, seen = {launch: 0, early: 0, rocks: 0, booms: 0, lights: 0, sounds: 0, depth: true, pipe: true}, boomed = new Set(), hits = [];
        const fx = Meteors.of(scene), log = [], startSfx = AudioManager.startSfx;
        AudioManager.startSfx = function (k, ...a) {log.push(k); return startSfx.call(this, k, ...a);};
        const cam = scene.cameras.main, shake = cam.shake, shakes = [];
        cam.shake = function (ms, v, ...a) {shakes.push([scene.time.now, v]); return shake.call(this, ms, v, ...a);};
        const take = foe.takeDamage;
        foe.takeDamage = function (...a) {hits.push(flames().some(k => k.meteor.boom >= 0) || boomed.size); return take.apply(this, a);};
        const watch = () => {
            const fs = flames(), n = rocks().length;
            if (fs.some(k => k.meteor.dy === -1)) {seen.launch = 1; if (n && !seen.fell) seen.early = 1;}
            if (n) seen.fell = 1;
            seen.rocks = Math.max(seen.rocks, n);
            fs.filter(k => k.meteor.boom >= 0).forEach(k => {boomed.add(k); if (Math.abs(k.depth - k.y - 1.5) > 0.01) seen.depth = `${k.depth} ${k.y}`;});
            if (fs.some(k => k.pipeline.name !== 'Meteor')) seen.pipe = fs.map(k => k.pipeline.name).join();
            seen.lights = Math.max(seen.lights, scene.lights.lights.length - lights0);
            seen.sounds = Math.max(seen.sounds, fx.sounds.filter(s => s.on).length);
        };
        scene.events.on('update', watch);
        p.learnAbility('meteorshower');
        const cast = p.useAb(foe, 'meteorshower', at(3, 3));
        await sleep(150);
        out.wait = [rocks().length, flames().length];       // 還在聚火
        out.cast = await cast;
        out.seen = seen;
        out.booms = boomed.size;
        out.hits = hits.length;
        out.sfx = [log.filter(k => k === ab.meteor.sfxIn).length, log.filter(k => ab.meteor.sfxHit.includes(k)).length];
        out.shake = [shakes.length > 0, shakes.every(([, v]) => v >= ab.meteor.shake * 0.5 - 1e-9 && v <= ab.meteor.shake + 1e-9),
            shakes.every(([n, v], i) => !i || n - shakes[i - 1][0] >= 120 || v > shakes[i - 1][1])];
        out.gone = await until(() => !flames().length && !rocks().length && scene.lights.lights.length === lights0 && !scene.children.list.some(k => ['fx-mist', 'p-soft'].includes(k.texture?.key) && k.type === 'Image'));
        scene.events.off('update', watch);

        // 落在水面、擋路的格子
        const mist = () => scene.children.list.filter(k => k.type === 'Image' && k.texture.key === 'fx-mist').length;
        const rip = [], surf = scene.waterSurf;
        scene.waterSurf = {ripple: (...a) => rip.push(a)};
        const land = async k => {
            const m0 = mist(), e0 = scene.children.list.filter(q => q.type === 'ParticleEmitter').length;
            const done = fx.boom(at(3, 3), 60, k, ab.meteor, d.DB.particle(ab.meteor.particle));
            const im = flames().at(-1), n = [mist() - m0 > 0, scene.children.list.filter(q => q.type === 'ParticleEmitter').length - e0, rip.length, im.depth === Infinity];
            await done;
            return n.join();
        };
        out.ground = await land('ground');
        out.water = await land('water');
        out.solid = await land('solid');
        scene.waterSurf = surf;

        // 一口氣 12 顆：燈、聲音不超過上限
        for (let i = 0; i < 12; i++) fx.boom(at(i % 7, 3), 50 + i * 3, 'ground', ab.meteor, null);
        out.cap = [scene.lights.lights.length - lights0, fx.lights.length, fx.sounds.length];
        out.capGone = await until(() => scene.lights.lights.length === lights0 && !flames().length);

        AudioManager.startSfx = startSfx;
        delete cam.shake;
        window.__m = {at: at(3, 3), foe, cd: () => {p.coms.ability._abilities.meteorshower.remain = 0;}};
        return out;
    });
    t.eq('石頭圖、碎石粒子、音效都載入了', JSON.stringify(r.data), '[true,true,true]');
    t.eq('聚火時還沒有隕石(空格的也等)', JSON.stringify(r.wait), '[0,0]');
    t.check('放得出來', r.cast);
    t.check('先有火光衝天', r.seen.launch);
    t.check('隕石落下有石頭', r.seen.rocks >= 3, String(r.seen.rocks));
    t.eq('10 顆都炸開', r.booms, 10);
    t.eq('敵人只中一顆', r.hits, 1);
    t.check('炸開排在該格的人前面、用 Meteor pipeline', r.seen.depth === true && r.seen.pipe === true, `${r.seen.depth} ${r.seen.pipe}`);
    t.eq('呼嘯一聲、爆炸 10 聲', JSON.stringify(r.sfx), '[1,10]');
    t.check('同時最多 4 盞燈、4 聲', r.seen.lights <= 4 && r.seen.lights > 0 && r.seen.sounds <= 4, JSON.stringify(r.seen));
    t.eq('震動：有震、照大小、沒震完只有更強的才蓋過', JSON.stringify(r.shake), '[true,true,true]');
    t.check('播完全部清掉', r.gone);
    t.eq('空地：塵土＋碎石', r.ground, 'true,1,0,false');
    t.eq('水面：只有漣漪', r.water, 'false,0,1,false');
    t.eq('屋頂、樹：只有火、畫在最上層', r.solid, 'false,0,1,true');
    t.eq('12 顆同時炸：燈、聲音封頂', JSON.stringify(r.cap), '[4,4,4]');
    t.check('封頂後也清得掉', r.capGone);

    if (process.env.SHOT)
    {
        for (const night of [false, true])
        {
            await t.eval(async (d, night) => {
                const s = d.GM.player.scene, m = window.__m;
                m.cd();
                if (night) s.lights.setAmbientColor(0x303048);
                s.cameras.main.stopFollow(); s.cameras.main.setZoom(2).centerOn(m.at.x, m.at.y - 40);
                d.game.scene.getScene('UI').cameras.main.setVisible(false);
                await new Promise(res => setTimeout(res, 1500));      // 上一輪的火燒完
                window.__cast = d.GM.player.useAb(m.foe, 'meteorshower', m.at);
            }, night);
            await t.waitFor(d => d.GM.player.scene.children.list.some(k => k.meteor?.boom >= 0), {what: '第一顆落地'});
            await t.eval(d => {d.GM.player.scene.tweens.timeScale = 0.25;});
            for (let i = 0; i < 12; i++) await t.page.screenshot({path: `${process.env.SHOT}/${night ? 'n' : 'd'}${String(i).padStart(2, '0')}.png`});
            await t.eval(d => {d.GM.player.scene.tweens.timeScale = 1;});
            await t.eval(() => window.__cast);
        }
    }

    // 放到一半換地圖：不報錯、不留東西
    await t.eval(async d => {
        const m = window.__m;
        m.cd();
        const {default: Meteors} = await import('/src/core/meteor.js');
        window.__fx = Meteors.of(d.GM.player.scene);
        for (let i = 0; i < 4; i++) window.__fx.boom(m.at, 60, 'ground', d.DB.ability('meteorshower').meteor, null);
        window.__fx.fall({from: {x: m.at.x + 100, y: m.at.y - 200}, to: m.at, size: 60, img: 'fx-meteor-rock'});
    });
    await t.gotoMap('m_04x05/house-01');
    t.check('換地圖：換一份新的、聲音停掉', await t.eval(async d => {
        const {default: Meteors} = await import('/src/core/meteor.js');
        return Meteors.of(d.GM.player.scene) !== window.__fx && window.__fx.sounds.every(s => !s.on);
    }));
});
