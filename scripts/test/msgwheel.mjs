// 道具格滾輪（包包／箱子／交易／偷竊）、訊息面板的位置跟浮沉：node scripts/test/msgwheel.mjs
import {run} from './harness.mjs'

run('msgwheel', async t => {
    await t.newGame();

    // ── 滾輪 ──
    const show = (tag) => t.eval((d, tag) => {
        const p = d.GM.player;
        const owner = Object.assign(Object.create(p), {close() {}, stopTrade() {}, stopSteal() {}});
        Object.defineProperty(owner, 'storage', {value: {capacity: 60, items: p.storage.items}});
        const f = d.Ui.get(tag);
        f.show(owner);
        const b = f.$('bag').getBounds(), c = d.game.canvas.getBoundingClientRect(), k = c.width / d.GM.w;
        return {x: c.x + (b.x + 60) * k, y: c.y + b.centerY * k, out: c.y + (b.y - 40) * k};
    }, tag);
    const oy = (tag) => t.eval((d, tag) => Math.round(d.Ui.get(tag).$('bag').childOY), tag);
    const wheel = async (dy) => {await t.page.mouse.wheel({deltaY: dy}); await new Promise(r => setTimeout(r, 150));};
    const step = await t.eval(d => d.GM.SLOT_SIZE + 5);

    for (const tag of ['inv', 'storage', 'trade', 'steal'])
    {
        const p = await show(tag), seq = [];
        await t.page.mouse.move(p.x, p.y);
        for (const dy of [100, 100, -100, -100, -100]) {await wheel(dy); seq.push(await oy(tag) / -step + 0);}
        t.eq(`${tag}：一格捲一列、到頂停住`, seq.join(), '1,2,1,0,0');
        for (let i = 0; i < 20; i++) {await wheel(100);}
        t.ok(`${tag}：到底停住`, await t.eval((d, tag) => {const b = d.Ui.get(tag).$('bag'); return b.childOY < 0 && Math.abs(b.childOY - b.bottomChildOY) < 1;}, tag));
        const end = await oy(tag);
        await t.page.mouse.move(p.x, p.out);
        await wheel(-100);
        t.eq(`${tag}：游標不在格子上不捲`, await oy(tag), end);
        await t.page.mouse.move(p.x, p.y);
        const n = await t.eval((d, tag) => {const s = d.Ui.get(tag).scene.input, a = s.listenerCount('wheel'); d.Ui.get(tag).close(); d.Ui.get('inv').isOpen && d.Ui.get('inv').close(); return [a > 0, s.listenerCount('wheel')].join();}, tag);
        t.eq(`${tag}：關掉就不聽滾輪`, n, 'true,0');
    }

    t.eq('捲到底後換開格子少的箱子：從頭顯示', await t.eval(d => {
        const f = d.Ui.get('storage'), b = f.$('bag'), p = d.GM.player, own = n => Object.defineProperty(Object.assign(Object.create(p), {close() {}}), 'storage', {value: {capacity: n, items: []}});
        f.show(own(60)); b.setChildOY(b.bottomChildOY); f.close();
        f.show(own(12)); const y = Math.round(b.childOY); f.close(); d.Ui.get('inv').close();
        return y;
    }), 0);

    await show('inv').then(p => t.page.mouse.move(p.x, p.y));
    t.eq('捲動時收起說明框', await t.eval(async d => {
        const {default: UiInfo} = await import('/src/ui/uiinfo.js');
        const bag = d.Ui.get('inv').$('bag'), s = bag.scene, b = bag.getBounds();
        UiInfo.show(d.UI.INFO.SLOT, Object.assign(Object.create(d.Ui.get('main').$type('button')[0]), {dat: '說明'}));
        const a = d.Ui.get('info').isOpen;
        s.input.emit('wheel', {worldX: b.centerX, worldY: b.centerY}, [], 0, 100);
        const out = [a, d.Ui.get('info').isOpen].join();
        d.Ui.get('inv').close();
        return out;
    }), 'true,false');

    // ── 訊息 ──
    const at = () => t.eval(d => {
        const m = d.Ui.get('message'), i = f => m.scene.children.getIndex(d.Ui.get(f).layer);
        return i('message') < i('ability') ? '底' : i('message') > i('option') && i('message') > i('inv') && i('message') < i('confirm') ? '上' : '?';
    });
    await t.eval(d => d.Ui.get('message').clean());
    t.eq('沒訊息：不顯示、排在底下', [await t.eval(d => d.Ui.get('message').isOpen), await at()].join(), 'false,底');
    const box = await t.eval(async d => {
        const m = d.Ui.get('message');
        for (let i = 1; i <= 5; i++) {m.push(`第${i}則很長很長很長很長很長很長的訊息`);}
        await new Promise(r => setTimeout(r, 2200));
        window.__t0 = m.scene.time.now;
        const b = m.getBounds(), hud = d.Ui.get('main').$type('panel').map(p => p.getElement('bg')).filter(Boolean)[0].getBounds();
        return {n: m.rows.length, left: Math.round(b.left), gap: Math.round(hud.top - b.bottom), fit: b.right <= hud.right + 1,
                inner: m.rows.every(r => r.getBounds().right <= b.right), click: m.getAllChildren().some(c => c.input?.enabled)};
    });
    t.eq('貼在 HUD 左區正上方、不超寬、不擋點擊', JSON.stringify(box), JSON.stringify({n: 5, left: 0, gap: 0, fit: true, inner: true, click: false}));
    t.eq('新訊息浮到面板上面', await at(), '上');
    await t.eval(d => {d.Ui.get('main')._craft();});
    await new Promise(r => setTimeout(r, 400));
    if (process.env.SHOT) {await t.page.screenshot({path: `${process.env.SHOT}/up.png`});}
    await t.waitFor(d => {const m = d.Ui.get('message'); return m.scene.children.getIndex(m.layer) === 0;}, {what: '沉回去'});
    const ms = await t.eval(d => d.Ui.get('message').scene.time.now - window.__t0);
    t.check('最後一則約 2 秒變灰就沉回面板底下', ms > 1000 && ms < 2500, ms);
    if (process.env.SHOT) {await t.page.screenshot({path: `${process.env.SHOT}/down.png`});}
    t.eq('沉下去還留著', await t.eval(d => [d.Ui.get('message').isOpen, d.Ui.get('message').rows.length].join()), 'true,5');
    await t.eval(d => {d.Ui.get('message').push('再一則');});
    t.eq('再來新訊息又浮上來', await at(), '上');
});
