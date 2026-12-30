// 皮膚(ui/skin.js)、文字層級 tone、底部 HUD、動態回饋(淡入／按下沉／血條殘影)：node scripts/test/skin.mjs
import {run} from './harness.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms));

run('skin', async t => {
    await t.newGame();

    t.eq('每張皮膚圖都載到、邊寬放得下', await t.eval(async d => {
        const {SKIN} = await import('/src/ui/skin.js');
        const tex = d.game.textures;
        return Object.entries(SKIN).filter(([, s]) => !tex.exists(s.img) || tex.get(s.img).getSourceImage().width <= s.b * 2).map(([k]) => k).join();
    }), '');
    t.eq('UI.BG 寫的 skin 都認得', await t.eval(async d => {
        const {SKIN} = await import('/src/ui/skin.js');
        return Object.entries(d.UI.BG).filter(([, v]) => v?.skin && !SKIN[v.skin]).map(([k]) => k).join();
    }), '');
    t.eq('setSkin 換圖、圖不存在退回純色', await t.eval(async d => {
        const {skinRect} = await import('/src/ui/skin.js'), s = d.game.scene.getScene('UI');
        const r = skinRect(s, {skin:'slot', width:40, height:40});
        r.setSkin('slot-sel');
        const out = [r.skin, r.width, skinRect(s, {skin:'nope'})].join();
        r.destroy();
        return out;
    }), 'slot-sel,40,');

    t.eq('tone：標題粗體 26、補充 16、自己寫的優先', await t.eval(async d => {
        const {uBbc} = await import('/src/ui/uicomponents.js'), s = d.game.scene.getScene('UI');
        const mk = c => {const o = uBbc(s, {text:'字', ...c}), r = [o.text, parseInt(o.style.fontSize)].join(); o.setText('新'); const n = o.text; o.destroy(); return r + ',' + n;};
        return [mk({tone:'title'}), mk({tone:'sub'}), mk({tone:'sub', fontSize:18}), mk({})].join('|');
    }), '[b]字[/b],26,[b]新[/b]|字,16,新|字,18,新|字,20,新');

    // ── HUD ──
    const hud = await t.eval(async d => {
        const {default: UiMain} = await import('/src/ui/uimain.js');
        const m = d.Ui.get('main'), tx = m.$('time');
        UiMain.updateTime(0, {d:123, h:7, m:5});
        const bg = m.$type('panel').map(p => p.getElement('bg')).filter(Boolean);
        const side = bg[2].getBounds(), b = tx.getBounds();
        tx.setText(tx.text);
        return {time: tx.text, n: bg.length, tall: bg[1].displayHeight > bg[0].displayHeight && bg[0].displayHeight === bg[2].displayHeight,
                bottom: bg.every(o => Math.round(o.getBounds().bottom) === 768), wide: Math.round(bg[0].getBounds().left) === 0 && Math.round(side.right) === 1024,
                fit: b.right <= side.right && tx.context.measureText(tx.text).width <= tx.width, click: bg.every(o => o.input?.enabled)};
    });
    t.eq('HUD：三區、中間較高、貼底佔滿、三位數天數放得下、底擋點擊', JSON.stringify(hud),
         JSON.stringify({time: 'D123 07:05', n: 3, tall: true, bottom: true, wide: true, fit: true, click: true}));

    const over = await t.eval(d => {
        const p = d.GM.player, own = Object.assign(Object.create(p), {close() {}, stopTrade() {}, stopSteal() {}});
        const bg = d.Ui.get('main').$type('panel').map(x => x.getElement('bg')).filter(Boolean).map(b => b.getBounds());
        const bad = [];
        const chk = (n, f) => {
            f();
            const r = d.Ui.get(n).getBounds();
            if (bg.some(b => Phaser.Geom.Intersects.GetRectangleIntersection(r, b).height > 1 && Phaser.Geom.Intersects.GetRectangleIntersection(r, b).width > 1)) bad.push(n);
            d.Ui.get(n).close();
        };
        const Phaser = {Geom: {Intersects: {GetRectangleIntersection: (a, b) => ({width: Math.min(a.right, b.right) - Math.max(a.x, b.x), height: Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y)})}}};
        chk('inv', () => d.Ui.get('inv').show(p));
        chk('profile', () => d.Ui.get('profile').show(p));
        chk('craft', () => d.Ui.get('main')._craft());
        chk('ability', () => d.Ui.get('ability').show());
        chk('storage', () => d.Ui.get('storage').show(own));
        chk('trade', () => d.Ui.get('trade').show(own));
        chk('steal', () => d.Ui.get('steal').show(own));
        chk('board', () => d.Ui.on('board', 'guild', 'board'));
        return bad.join();
    });
    t.eq('面板都不壓到 HUD', over, '');

    // ── 動態 ──
    await t.eval(d => {
        d.Ui.closeAll();
        const p = d.Ui.get('profile');
        p.show(d.GM.player);
        return Promise.resolve().then(() => {window.__a = p.getElement('bg').alpha;});
    });
    t.eq('面板打開從透明淡入', await t.eval(() => window.__a), 0);
    await t.waitFor(d => d.Ui.get('profile').getElement('bg').alpha === 1, {what: '淡入完'});
    t.eq('已經開著再 show 不重播', await t.eval(async d => {
        const p = d.Ui.get('profile');
        p.show(d.GM.player);
        await Promise.resolve();
        const a = p.getElement('bg').alpha;
        p.close();
        return [a, p.isOpen].join();
    }), '1,false');

    t.eq('按鈕：滑過換亮圖、按下沉 1px、放開復原', await t.eval(d => {
        const b = d.Ui.get('main').$type('button')[0], y0 = b._bg.y, out = [b._bg.skin];
        b.emit('pointerover'); out.push(b._bg.skin);
        b.emit('pointerdown'); out.push(b._bg.y - y0);
        b.emit('pointerout'); out.push(b._bg.y - y0, b._bg.skin);
        return out.join();
    }), 'btn,btn-over,1,0,btn');

    const bar = f => t.eval(new Function('d', `const w = d.Ui.get('main')._hp, h = w.p; window.__hp = h; ${f}; return [h.bar.value, h.ghost.value].map(v => +v.toFixed(2)).join();`));
    await bar('w.setValue(100, 100)');
    t.eq('扣血：血條馬上到、殘影還在', await bar('w.setValue(60, 100)'), '0.6,1');
    await t.waitFor(d => Math.abs(window.__hp.ghost.value - 0.6) < 0.001, {what: '殘影跟上'});
    t.eq('補血：殘影直接跟上', await bar('w.setValue(90, 100)'), '0.9,0.9');
    await bar('w.setValue(20, 100)');
    await wait(400);
    t.ok('血量 <30%：血條在閃', await t.eval(d => window.__hp.bar.alpha < 1));
    await bar('w.setValue(50, 100)');
    t.eq('回到 30% 以上就停', await t.eval(d => window.__hp.bar.alpha), 1);
});
