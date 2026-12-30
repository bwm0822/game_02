// 特效工具（tools/fx）：用 window.__fx 直接呼叫，OPFS 當假的 public/assets
import {run} from './harness.mjs'

run('fx-tool', async t => {
    const base = t.page.url();
    await t.page.goto(new URL('tools/fx/', base).href);
    await t.page.waitForFunction(() => window.__fx && Object.keys(window.__fx.S.refs).length);

    const r = await t.page.evaluate(async () => {
        const fx = window.__fx, S = fx.S, D = fx.D, out = {};
        const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
        const get = (f) => fetch(f, {cache: 'no-store'}).then(r => r.text());
        const fire = (el, v) => {el.value = v; el.dispatchEvent(new Event('change'));};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const dlg = document.getElementById('dlgAsk');
        const save = async () => {
            let done = false;
            const p = D.save().finally(() => {done = true;});
            while (!done) {if (dlg.open) dlg.close('save'); await sleep(20);}
            await p;
        };

        const orig = await get('/assets/json/fx.json');
        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const assets = await dir(opfs, 'assets'), json = await dir(assets, 'json');
        const disk = async () => (await (await json.getFileHandle('fx.json')).getFile()).text();
        await write(json, 'fx.json', orig);
        await write(json, 'ability.json', await get('/assets/json/ability.json'));

        await D.setAssets(assets);
        out.load = Object.keys(S.data).length === Object.keys(JSON.parse(orig)).length;
        await save();
        out.roundtrip = (await disk()) === orig;

        // 引用：action 類（lifesteal）不算；ability／item 有、fx 沒有的列在缺特效
        out.refsBurn = S.refs.burn?.some(r => r.tab === 'ability');
        out.noAction = !('lifesteal' in S.refs);
        out.missing = fx.missing();
        out.groups = qa('#list .group').map(g => g.textContent);

        // 缺特效：選了顯示「用範本建立」，建立後離開缺特效
        const m = out.missing[0];
        S.sel = m; S.view = 'form'; fx.render();
        qa('#view button').find(b => b.textContent === '用範本建立').click();
        out.created = [!!S.data[m]?.img, !fx.missing().includes(m), S.sel];
        D.undo();

        // cell 表單：縮放填範圍、翻面選隨機、清空刪 key
        S.sel = 'stun'; S.view = 'form'; fx.render();
        fire(q('[data-k="cell.scale"]'), '0.8, 1.2');
        out.scale = JSON.stringify(S.data.stun.cell.scale);
        fire(q('[data-k="cell.flipX"]'), 'random');
        out.flip = S.data.stun.cell.flipX;
        fire(q('[data-k="cell.scale"]'), '');
        out.scaleGone = 'scale' in S.data.stun.cell;
        D.undo(); D.undo(); D.undo();
        out.undo = JSON.stringify(S.data.stun) === JSON.stringify(JSON.parse(orig).stun);

        // 檢查：flash 有 idle 要警告；body 只能 angle
        D.set('poison', ['idle'], {duration: 300});
        out.flashIdle = fx.validate('poison').some(w => w.includes('idle'));
        D.undo();
        D.set('stun', ['body'], {angle: {from: -5, to: 5}, x: 3, duration: 200});
        out.bodyWarn = fx.validate('stun').some(w => w.includes('body 只支援 angle'));
        D.undo();

        // 階段移除、建立
        const before = JSON.stringify(S.data.stun);
        S.sel = 'stun'; fx.render();
        D.set('stun', ['tick'], undefined);
        out.tickGone = 'tick' in S.data.stun;
        D.undo();
        out.stageUndo = JSON.stringify(S.data.stun) === before;

        // tween 表單：時間參數、值的寫法切換、相對值、改屬性名（位置不變）、加屬性、JSON 切換
        S.sel = 'stun'; S.view = 'form'; fx.render();
        const stun0 = JSON.stringify(S.data.stun);
        fire(q('[data-k="spawn.duration"]'), '300');
        fire(q('[data-k="spawn.scale#mode"]'), 'num');
        out.twNum = [S.data.stun.spawn.duration, S.data.stun.spawn.scale];
        fire(q('[data-k="spawn.scale#name"]'), 'alpha');
        out.renameProp = Object.keys(S.data.stun.spawn).join(',');
        fire(q('[data-k="end.#add"]'), 'angle');
        out.addProp = S.data.stun.end.angle;
        D.set('stun', ['spawn', 'ease'], 'Nope.Out');
        out.easeWarn = fx.validate('stun').some(w => w.includes('Nope.Out'));
        for (let i = 0; i < 5; i++) D.undo();
        S.sel = 'poison'; fx.render();
        const poison0 = JSON.stringify(S.data.poison);
        out.relSign = q('[data-k="end.y#sign"]')?.value;
        fire(q('[data-k="end.y"]'), '6');
        out.rel = S.data.poison.end.y;
        D.undo();
        out.twUndo = JSON.stringify(S.data.stun) === stun0 && JSON.stringify(S.data.poison) === poison0;
        [...q('#view').querySelectorAll('.box')].find(b => b.querySelector('.bar [title="spawn"]')).querySelector('button.on, .bar button[title="整段用 JSON 改"]').click();
        out.jsonMode = !!q('[data-k="spawn.#json"]');
        S.sel = 'stun'; fx.render();
        out.bodyOnly = [q('[data-k="body.#add"]'), q('[data-k="body.angle#name"]')?.options.length];

        // 改名：確認框列出 ability.json 的引用
        const p = D.rename('burn', 'burn2');
        for (let i = 0; i < 200 && !dlg.open; i++) await sleep(20);
        out.renameDlg = dlg.textContent.includes('json/ability.json');
        dlg.close('cancel'); await p;

        // 預覽：Phaser 跑遊戲的 FxCell；預設角色是怪物
        const PV = fx.PV, st = PV.st;
        const until = async (f) => {for (let i = 0; i < 250 && !f(); i++) await sleep(20); return f();};
        const usesImage = key => st.imgs.has(key) && st.fx?.img === st.imgs.get(key) && st.scene.textures.exists(st.fx.img);
        PV.P.auto = false;
        S.sel = 'stun'; S.view = 'form'; fx.render();
        out.pvEl = !!q('#view .pv .stage canvas');
        await until(() => usesImage('fx-stun') && st.root);
        out.pvRole = st.ext.roles[PV.P.role]?.kind;
        PV.replay();
        // stun：align top → 掛在圖範圍（view.rect）上緣；有 body → 身體會擺
        out.stunCell = [!!st.cur, st.cur?.cell.holder.y === st.view.rect.y, !!st.cur?.body];
        await sleep(200);
        out.bodySwing = st.view.shape.angle !== 0;
        PV.off();
        out.offReset = [st.cur, st.view.shape.angle];
        // 改了就重播、預覽元素不重建
        const cv = q('#view .pv .stage canvas');
        // body 會讓圖示繞腳底轉，比位置前先拿掉
        D.commit(() => {S.data.stun.cell.align = 'bottom'; delete S.data.stun.body;});
        await until(() => st.fx?.cell.align === 'bottom');
        out.rerender = [q('#view .pv .stage canvas') === cv, st.cur?.cell.holder.y === st.view.rect.y + st.view.rect.h];
        D.undo();
        // poison：閃一下，不常駐，播完自己消失
        S.sel = 'poison'; fx.render();
        await until(() => usesImage('fx-poison'));
        PV.stop(); PV.on();
        out.flash = [st.cur?.cell ?? null, st.flashes.size];
        await until(() => st.flashes.size === 0);
        out.flashDone = st.flashes.size;
        // burn：只有常駐粒子（沒 img、沒 tickParticle）＝不建 cell、不警告，tick 不另外噴；解除停止發射
        S.sel = 'burn'; fx.render();
        await until(() => st.fx?.particle === 'burning');
        out.burnWarns = fx.validate('burn');
        PV.stop(); PV.on();
        const ptOn = st.cur?.part;
        out.burnPart = [ptOn?.emitter?.texture.key, !!ptOn?.target, st.cur?.cell ?? null, st.flashes.size];
        PV.tick();
        out.burnTick = [st.bursts.size, st.flashes.size];
        PV.off();
        out.burnOff = [st.cur, ptOn?.emitter?.emitting ?? false];
        PV.stop();
        out.burnStop = [ptOn?.emitter ?? null, st.bursts.size];
        D.set('burn', ['particle'], 'nope-p');
        out.badPart = fx.validate('burn').some(w => w.includes('particle 在 particle.json 沒有：nope-p'));
        D.undo();
        PV.stop();
        // 區域特效：firewall 被技能 zoneFx 引用；表單換成區域欄位，預覽排 zoneW×zoneH 格
        S.sel = 'icewall'; PV.P.auto = false; fx.render();
        const iceForm = [!!q('[data-k="cell.jitter"]'), !!q('[data-k="cell.flash"]'), !!q('[data-k="spawn.stagger"]'), !!q('[data-k="spawn.from"]'),
                        qa('#view .box .bar [title="body"]').length];
        S.sel = 'firewall'; fx.render();
        out.zoneRef = (S.refs.firewall ?? []).map(r => `${r.tab}:${r.id}:${r.type}`).join(',');
        out.zoneForm = iceForm;
        out.fireWarns = fx.validate('firewall');
        out.fireForm = [['fire.h', 'fire.front', 'fire.speed', 'fire.px', 'fire.colors', 'fire.particle', 'light.n', 'mark.img', 'mark.glow', 'mark.dur'].filter(k => !q(`[data-k="zone.${k}"]`)), !!q('[data-k="cell.size"]'), !!q('[data-k="spawn.stagger"]')];
        fire(q('[data-k="zone.fire.colors"]'), '#ff0000, #00ff00');
        out.fireBad = [S.data.firewall.zone.fire.colors.length, fx.validate('firewall').some(w => w.includes('zone.fire.colors'))];
        D.undo();
        await until(() => st.zone && usesImage('fx-firewall') && st.zfx?.fire);
        const fwall = st.zfx?.fire;
        out.firePv = [fwall?.sheets.length, fwall?.sheets.every(k => k.pipeline.name === 'Fire'), await until(() => fwall.cells.every(k => k.g === 1))];
        out.zoneCells = [st.zfx?.cells.length, PV.st.sel.disabled];
        await until(() => st.zfx?.parts.length);
        const zp = st.zfx?.parts[0], zq = zp?.emitter?.quantity;
        out.zonePart = [typeof zq === 'number' ? zq : zq?.propertyValue, (() => {const xs = Array.from({length: 400}, () => zp.emitter.emitZones[0].source.getRandomPoint({}).x); return xs.every(x => Math.abs(x) <= 80) && Math.max(...xs) - Math.min(...xs) > 128;})()];
        PV.off();
        out.fireOff = [await until(() => fwall.sheets.length === 0), st.pdefs.smoke?.mode];
        out.zoneOff = st.zfx;
        // 毒霧：zone 表單、檢查；預覽一排一個 emitter、快結束變淡、停止全清
        S.sel = 'poisonmist'; fx.render();
        const mist0 = JSON.stringify(S.data.poisonmist);
        out.mistWarns = fx.validate('poisonmist');
        out.mistForm = ['ground', 'rows', 'lit', 'fade', 'particle', 'light.r', 'light.i', 'light.color'].filter(k => !q(`[data-k="zone.${k}"]`));
        fire(q('[data-k="zone.fade"]'), '2');
        out.fadeWarn = [S.data.poisonmist.zone.fade, fx.validate('poisonmist').some(w => w.includes('zone.fade'))];
        D.undo();
        for (const k of ['r', 'i', 'color']) fire(q(`[data-k="zone.light.${k}"]`), '');
        out.lightGone = 'light' in S.data.poisonmist.zone;
        for (let i = 0; i < 3; i++) D.undo();
        out.mistUndo = JSON.stringify(S.data.poisonmist) === mist0;
        await until(() => usesImage('fx-poison-ground') && st.zfx?.parts.length === 5);
        const mist = st.zfx, ems = () => mist.parts.map(p => p.emitter);
        out.mistRows = [mist?.parts.length, new Set(ems().map(e => e.depth)).size];
        mist.fade();
        await until(() => Math.abs(ems()[0].alpha - S.data.poisonmist.zone.fade) < 0.001);
        out.mistFade = Math.round(ems()[0].alpha * 100) / 100 === S.data.poisonmist.zone.fade;
        PV.stop();
        out.mistStop = [st.zfx, st.zfxs.size, ems().filter(Boolean).length];
        // 暴風雪：25 格、直立漩渦
        S.sel = 'blizzard'; fx.render();
        out.snowWarns = fx.validate('blizzard');
        out.snowForm = ['vortex.img', 'vortex.n', 'vortex.arcs', 'vortex.period', 'vortex.h', 'vortex.flat', 'vortex.fogImg', 'vortex.fog', 'sfx.in', 'sfx.loop', 'sfx.vol'].filter(k => !q(`[data-k="zone.${k}"]`));
        await until(() => st.zfx?.vortex?.ps.some(p => p.im.visible));
        const vx = st.zfx?.vortex;
        out.snow = [st.zfx?.cells.length, !!vx && vx.ps.every(p => p.im.frame.width === (p.kind === 'fog' ? 64 : 48))];
        PV.stop();
        out.snowStop = vx?.ps.length;
        S.sel = 'stun'; fx.render();
        await until(() => !st.zone && st.cur);
        out.backToRole = [!!st.cur, st.root.visible, PV.st.sel.disabled];
        PV.stop();

        // 冰封：表單換成 ice 欄位、沒警告；預覽凍好、被打、解除收掉
        S.sel = 'frozen'; PV.P.auto = false; fx.render();
        out.iceWarns = fx.validate('frozen');
        out.iceForm = [Object.keys(fx.SC.ICE).filter(k => !q(`[data-k="ice.${k}"]`)), !!q('[data-k="cell.size"]')];
        await until(() => st.fx?.ice && st.cur?.cell?.formed);
        const ice = st.cur?.cell;
        out.ice = [!!ice?.formed, ice?.spikes.length > 6, st.view.shape.tintTopLeft !== 0xffffff];
        PV.hit();
        out.iceHit = !!ice?.shake;
        PV.off();
        out.iceOff = [await until(() => !ice.front.scene), st.view.shape.tintTopLeft === 0xffffff];
        D.set('frozen', ['ice', 'alpha'], 3); D.set('frozen', ['ice', 'img'], 'fx-frozen');
        out.iceBad = ['ice.alpha', 'ice.img'].every(k => fx.validate('frozen').some(w => w.includes(k)));
        D.undo(); D.undo();
        PV.stop();

        // 自動循環
        S.sel = 'poison'; fx.render();
        await until(() => usesImage('fx-poison') && !st.zone);
        PV.P.auto = true; PV.replay();
        await until(() => st.flashes.size > 0);
        out.auto = st.flashes.size > 0;
        PV.stop();
        return out;
    });

    t.check('讀入全部', r.load);
    t.check('沒改就存檔，內容一字不差', r.roundtrip);
    t.check('ability 的 burn 算引用', r.refsBurn);
    t.check('action 類效果不收', r.noAction);
    t.check('有缺特效的效果', r.missing.length > 0, r.missing.join(','));
    t.check('左欄分組', r.groups.some(g => g.includes('缺特效')), r.groups.join(' | '));
    t.eq('缺特效用範本建立', JSON.stringify(r.created), JSON.stringify([true, true, r.missing[0]]));
    t.eq('縮放填範圍', r.scale, '[0.8,1.2]');
    t.eq('翻面隨機', r.flip, 'random');
    t.eq('清空刪 key', r.scaleGone, false);
    t.check('undo 回原樣', r.undo);
    t.check('閃一下有 idle 會警告', r.flashIdle);
    t.check('body 有 angle 以外的屬性會警告', r.bodyWarn);
    t.eq('移除階段', r.tickGone, false);
    t.check('階段 undo', r.stageUndo);
    t.eq('時長、從→到切成數值（取 to）', JSON.stringify(r.twNum), JSON.stringify([300, 1]));
    t.eq('相對值顯示 -=', r.relSign, '-=');
    t.eq('改相對值數字', r.rel, '-=6');
    t.eq('改屬性名，位置不變', r.renameProp, 'alpha,duration,ease');
    t.eq('加屬性用預設值', r.addProp, 0);
    t.check('不認識的曲線會警告', r.easeWarn);
    t.check('tween 表單 undo 回原樣', r.twUndo);
    t.check('JSON 切換', r.jsonMode);
    t.eq('body 只有 angle', JSON.stringify(r.bodyOnly), JSON.stringify([null, 1]));
    t.check('改名列出 ability.json 的引用', r.renameDlg);
    t.check('預覽有 Phaser 畫布', r.pvEl);
    t.eq('預設角色是怪物', r.pvRole, 'monster');
    t.eq('stun 上身：常駐、掛在 view 上緣、有 body', JSON.stringify(r.stunCell), JSON.stringify([true, true, true]));
    t.check('body 讓身體擺動', r.bodySwing);
    t.eq('解除後身體轉回正', JSON.stringify(r.offReset), JSON.stringify([null, 0]));
    t.eq('改欄位就重播、畫布不重建', JSON.stringify(r.rerender), JSON.stringify([true, true]));
    t.eq('閃一下不常駐', JSON.stringify(r.flash), JSON.stringify([null, 1]));
    t.eq('閃一下播完自己消失', r.flashDone, 0);
    t.eq('burn 只有粒子：沒有任何警告', JSON.stringify(r.burnWarns), '[]');
    t.eq('burn 上身：粒子常駐跟著角色、不建 cell、不閃', JSON.stringify(r.burnPart), JSON.stringify(['p-soft', true, null, 0]));
    t.eq('burn tick：沒 tickParticle、不另外噴也不閃', JSON.stringify(r.burnTick), JSON.stringify([1, 0]));
    t.eq('解除：停止發射', JSON.stringify(r.burnOff), JSON.stringify([null, false]));
    t.eq('停止：粒子全部清掉', JSON.stringify(r.burnStop), JSON.stringify([null, 0]));
    t.check('particle 指到不存在的 id 會警告', r.badPart);
    t.eq('firewall 是技能 zoneFx 的引用', r.zoneRef, 'ability:firewall:zone');
    t.eq('區域表單：有抖動／逐格間隔／從哪開始，沒有閃一下／body', JSON.stringify(r.zoneForm), JSON.stringify([true, false, true, true, 0]));
    t.eq('區域預覽排 5×1 格、角色下拉停用', JSON.stringify(r.zoneCells), JSON.stringify([5, true]));
    t.eq('區域粒子：spawn 完整片一個 emitter，quantity×5、鋪滿 5 格寬', JSON.stringify(r.zonePart), JSON.stringify([5, true]));
    t.eq('區域解除', r.zoneOff, null);
    t.eq('火牆沒有警告', JSON.stringify(r.fireWarns), '[]');
    t.eq('火牆表單：欄位齊全（列缺的）、沒有格子框、有逐格間隔', JSON.stringify(r.fireForm), '[[],false,true]');
    t.eq('火的顏色不是 5 個會警告', JSON.stringify(r.fireBad), '[2,true]');
    t.eq('火牆預覽：前後兩片、shader、長滿', JSON.stringify(r.firePv), '[2,true,true]');
    t.eq('火牆預覽：解除縮掉、有煙', JSON.stringify(r.fireOff), '[true,"burst"]');
    t.eq('毒霧沒有警告', JSON.stringify(r.mistWarns), '[]');
    t.eq('毒霧 zone 表單欄位齊全（列缺的）', JSON.stringify(r.mistForm), '[]');
    t.eq('zone.fade 超出範圍會警告', JSON.stringify(r.fadeWarn), JSON.stringify([2, true]));
    t.eq('光的欄位全清空＝刪掉 light', r.lightGone, false);
    t.check('zone 表單 undo 回原樣', r.mistUndo);
    t.eq('毒霧預覽：5 排各一個 emitter、深度各不同', JSON.stringify(r.mistRows), '[5,5]');
    t.check('毒霧預覽：快結束變淡', r.mistFade);
    t.eq('毒霧預覽：停止全清', JSON.stringify(r.mistStop), JSON.stringify([null, 0, 0]));
    t.eq('暴風雪沒有警告', JSON.stringify(r.snowWarns), '[]');
    t.eq('漩渦、音效表單欄位齊全（列缺的）', JSON.stringify(r.snowForm), '[]');
    t.eq('暴風雪預覽：25 格、雪點用 spritesheet 的格子、霧用毒霧的圖', JSON.stringify(r.snow), '[25,true]');
    t.eq('暴風雪預覽：停止全清', r.snowStop, 0);
    t.eq('換回效果特效：放回角色', JSON.stringify(r.backToRole), JSON.stringify([true, true, false]));
    t.eq('冰封沒有警告', JSON.stringify(r.iceWarns), '[]');
    t.eq('冰封表單：欄位齊全（列缺的）、沒有格子大小', JSON.stringify(r.iceForm), '[[],false]');
    t.eq('冰封預覽：凍好、身體染色', JSON.stringify(r.ice), '[true,true,true]');
    t.check('冰封預覽：被打會抖', r.iceHit);
    t.eq('冰封預覽：解除收掉、恢復原色', JSON.stringify(r.iceOff), '[true,true]');
    t.check('冰封：不對的圖、alpha 會警告', r.iceBad);
    t.check('自動循環會播', r.auto);
    await t.page.evaluate(() => {const d = document.getElementById('dlgAsk'); if (d?.open) d.close('cancel');});
    await t.rightResize('__fx', 'fx', 160, 140);
    await t.formFits('__fx');

    // 殼：「用到的」↗ 跳到能力分頁那個技能；特效存檔後能力分頁的效果 id 建議跟著更新
    await t.page.goto(new URL('tools/#fx', base).href);
    await t.page.waitForFunction(() => window.__tools);
    const s = await t.page.evaluate(async () => {
        const T = window.__tools, out = {};
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f) => {for (let i = 0; i < 250 && !f(); i++) await sleep(20); return f();};
        const get = (f) => fetch(f, {cache: 'no-store'}).then(r => r.text());
        const opfs = await navigator.storage.getDirectory();
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game'), json = await dir(proj, 'public', 'assets', 'json');
        for (const f of ['fx', 'ability', 'ab_tree', 'item', 'role', 'local']) await write(json, `${f}.json`, await get(`/assets/json/${f}.json`));
        await T.setProject(proj);
        const win = (tab) => T.S.frames[tab]?.contentWindow;
        await until(() => win('fx')?.__fx?.S.assets);
        const fx = win('fx').__fx;
        fx.S.sel = 'burn'; fx.S.view = 'form'; fx.render();
        const a = win('fx').document.querySelector('#view .refs a.go');
        out.target = a?.textContent;
        a.click();
        out.jump = !!await until(() => location.hash === '#ability' && win('ability')?.__ab?.S.sel && out.target.includes(win('ability').__ab.S.sel));
        return out;
    });
    t.check('↗ 跳到能力分頁那個技能', s.jump, s.target);
});
