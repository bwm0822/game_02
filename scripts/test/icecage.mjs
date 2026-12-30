// 冰封外觀 fx.json 的 ice（src/core/icecage.js）：前後夾住包過頭頂、染色、回合等凍好、被打抖一下不破也不彈、解除炸碎清乾淨、竄到一半解除、凍著打死、讀檔直接凍好、大小照體型
import {run} from './harness.mjs'

run('icecage', async t => {
    await t.newGame();
    const r = await t.eval(async d => {
        const {default: Dummy} = await import('/src/roles/dummy.js');
        const {Npc} = await import('/src/roles/npc.js');
        const p = d.GM.player, scene = p.scene, map = scene.map, {GM} = d, out = {};
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const until = async f => {for (let i = 0; i < 400 && !f(); i++) await sleep(20); return !!f();};
        const free = (x, y) => map.getWeightByTile(x, y) === GM.W.EMPTY && !map.isBlocked(x, y);
        let o;
        for (let y = 1; y < map.map.height - 6 && !o; y++) for (let x = 1; x < map.map.width - 10 && !o; x++)
            if (Array.from({length: 40}, (_, i) => free(x + i % 10, y + Math.floor(i / 10))).every(Boolean)) o = [x, y];
        const at = (x, y) => map.tileToWorld(o[0] + x, o[1] + y);
        p.updatePos(at(0, 1));
        const npc = (id, x, y) => {const q = at(x, y), n = new Npc(scene, q.x, q.y); n.init_runtime(id); return n;};
        const a = new Dummy(scene, at(2, 1).x, at(2, 1).y).init_runtime({id: 'dummy'}) ?? null;
        const wolf = npc('wolf', 4, 1), horse = npc('horse', 7, 1), v = npc('villager-m-1', 2, 3), v2 = npc('villager-m-2', 4, 3);
        const freeze = (r, dur = 2) => r.addEffs([{type: 'debuff', id: 'frozen', ctrl: true, dur}], 'target', 'hit');
        const cage = r => Object.values(r.coms).map(c => c._fxMap?.frozen).find(Boolean)?.cell;
        const tints = r => [...new Set(r.view.sprites.filter(s => s.visible && s.tintTopLeft !== undefined).map(s => s.tintTopLeft))];
        const bits = () => scene.children.list.filter(k => k.texture?.key === 'fx-ice-bits').length;
        const icy = tints(a).join() === String(0xffffff);

        freeze(a);
        const c = cage(a), idx = k => a.getIndex(k);
        out.start = [c.formed, c.spikes.some(s => s.im.visible), icy];
        let waited = false;
        const w = a.wait().then(() => {waited = c.formed;});
        out.layers = idx(c.back) < idx(a.view) && idx(c.front) === idx(a.view) + 1;
        a.popup('1');
        out.textFront = await until(() => a.list.some(k => k.text?.includes?.('1') && idx(k) > idx(c.front)));
        await w;
        out.waited = waited;
        const box = a.view.bodyBox, tops = f => Math.min(...c.spikes.filter(s => s.front === f).map(s => s.im.y - s.im.displayHeight));
        out.cover = tops(true) < box.y && tops(false) < box.y && c.spikes.every(s => s.im.visible);
        const colour = tints(a);
        out.tint = colour.length === 1 && colour[0] !== 0xffffff;

        // 被打：身體不彈、冰抖、掉碎冰，閃白之後回到冰的顏色；冰還在
        const sh = a.view.shape, x0 = sh.x;
        let moved = 0, shook = 0;
        const watch = () => {moved = Math.max(moved, Math.abs(sh.x - x0)); shook = Math.max(shook, Math.abs(c.front.x));};
        scene.events.on('postupdate', watch);
        a.takeDamage({amount: -1}, p);
        out.chips = bits() > 0;
        await until(() => c.front.x === 0 && shook > 0);
        await until(() => tints(a).join() === colour.join());
        scene.events.off('postupdate', watch);
        out.hit = [moved, shook > 0, tints(a).join() === colour.join(), cage(a) === c, c.formed];

        // 反光不留東西
        await until(() => !c.shining);
        const n0 = c.front.length;
        await c.tick();
        out.glint = c.front.length === n0;

        // 解除：炸碎、恢復原色、清乾淨；沒冰時被打照樣會彈
        a.clearEffs();
        out.off = [tints(a).join() === String(0xffffff), bits() > 5, !cage(a)];
        out.clean = [await until(() => !c.front.scene && !c.back.scene), await until(() => bits() === 0), c.timer];
        moved = 0;
        scene.events.on('postupdate', watch);
        a.takeDamage({amount: -1}, p);
        out.bounce = await until(() => moved > 1);
        scene.events.off('postupdate', watch);

        // 竄到一半就解除：不會又凍回來
        freeze(a);
        const half = cage(a);
        await until(() => half.spikes.some(s => s.im.visible));
        a.clearEffs();
        out.half = [await until(() => !half.front.scene), half.formed, half.timer ?? null, tints(a).join() === String(0xffffff)];

        // 讀檔：直接凍好
        a.fxOn('frozen', {skipSpawn: true});
        out.load = [cage(a).formed, cage(a).spikes.every(s => s.im.visible && s.im.scaleY === s.sy)];
        a.fxOff('frozen');

        // 大小照體型
        freeze(wolf); freeze(horse);
        const [cw, ch] = [cage(wolf), cage(horse)];
        out.size = [cw.h < ch.h, cw.w > c.w, cw.spikes.length > c.spikes.length];

        // 冰柱(不透明的像素，連傾斜)、霜圈都不超出佔格
        await wolf.wait(); await horse.wait();
        const span = (who, k) => {
            const xs = [];
            for (const im of [k.ring, ...k.spikes.map(s => s.im)])
            {
                const f = im.frame, cv = document.createElement('canvas'), g = cv.getContext('2d'), m = im.getWorldTransformMatrix();
                cv.width = f.cutWidth; cv.height = f.cutHeight;
                g.drawImage(f.source.image, f.cutX, f.cutY, cv.width, cv.height, 0, 0, cv.width, cv.height);
                const px = g.getImageData(0, 0, cv.width, cv.height).data;
                for (let i = 0; i < cv.width * cv.height; i++) if (px[i * 4 + 3])
                    for (const e of [0, 1]) xs.push(m.transformPoint(i % cv.width + e - im.displayOriginX, Math.floor(i / cv.width) - im.displayOriginY).x);
            }
            const b = who.view.gridBB, [l, r] = xs.reduce(([l, r], x) => [Math.min(l, x), Math.max(r, x)], [Infinity, -Infinity]);
            return [l - (b.x - b.w / 2), b.x + b.w / 2 - r].map(v => Math.round(v * 10) / 10);
        };
        freeze(p);
        await p.wait();
        out.fit = {p: span(p, cage(p)), wolf: span(wolf, cw), horse: span(horse, ch)};
        p.clearEffs();

        // 凍好之後打死：冰收掉、照樣變灰倒地；還沒凍好就打死＝沒有碎冰
        freeze(v);
        const cv = cage(v);
        await until(() => cv.formed);
        v.takeDamage({amount: -99999}, p);
        await v.waitDying();
        out.dead = [!cage(v), await until(() => !cv.front.scene), tints(v).join() === String(0x888888), v.view.shape.angle !== 0];
        await until(() => bits() === 0);
        freeze(v2);
        const cv2 = cage(v2);
        v2.takeDamage({amount: -99999}, p);
        out.instant = [bits(), await until(() => !cv2.front.scene)];
        freeze(v2);
        out.corpse = !cage(v2);

        // 凍著時整個物件被移除：計時器停掉
        wolf._remove();
        out.removed = await until(() => !cw.timer);
        return out;
    });
    t.eq('一開始只有霜圈，冰柱還沒出來、身體還沒變色', JSON.stringify(r.start), '[false,false,true]');
    t.check('後排在人後面、前排緊接在人前面', r.layers);
    t.check('傷害數字在冰前面', r.textFront);
    t.check('root.wait() 等到凍好', r.waited);
    t.check('前後排都高過頭頂', r.cover);
    t.check('身體染色', r.tint);
    t.check('被打：掉碎冰', r.chips);
    t.eq('被打：身體不彈、冰會抖、閃白後回到冰的顏色、冰沒破', JSON.stringify(r.hit), '[0,true,true,true,true]');
    t.check('反光完不留東西', r.glint);
    t.eq('解除：馬上恢復原色、噴碎冰', JSON.stringify(r.off), '[true,true,true]');
    t.eq('解除：冰、碎冰、計時器都清掉', JSON.stringify(r.clean), '[true,true,null]');
    t.check('沒結凍時被打照樣會彈', r.bounce);
    t.eq('竄到一半解除：清乾淨、不會又凍回來', JSON.stringify(r.half), '[true,false,null,true]');
    t.eq('讀檔直接是凍好的樣子', JSON.stringify(r.load), '[true,true]');
    t.eq('狼比馬矮、比木樁寬、冰柱比較多根', JSON.stringify(r.size), '[true,true,true]');
    for (const [k, v] of Object.entries(r.fit)) t.check(`${k}：冰柱、霜圈不超出佔格，也沒縮太多`, v.every(x => x >= -0.5 && x <= 2.5), v.join());
    t.eq('凍著打死：冰炸掉、變灰倒地', JSON.stringify(r.dead), '[true,true,true,true]');
    t.eq('還沒凍好就打死：不噴碎冰、清掉', JSON.stringify(r.instant), '[0,true]');
    t.check('屍體不會再結冰', r.corpse);
    t.check('物件移除：反光計時器停掉', r.removed);
});
