// 試穿（tools/fit）：用 window.__fit 直接呼叫，OPFS 當假的專案根目錄（public/assets/json 放 role.json、item.json）
import {run} from './harness.mjs'

run('fit', async t => {
    await t.page.goto(new URL('tools/fit/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__fit);

    const r = await t.page.evaluate(async () => {
        const F = window.__fit, S = F.S, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const save = async (...answers) => {
            let done = false;
            const p = F.save().finally(() => {done = true;}), seen = [];
            while (!done)
            {
                if ($('dlgAsk').open) {seen.push($('dlgAsk').textContent); $('dlgAsk').close(answers.shift() ?? 'cancel');}
                await sleep(20);
            }
            await p;
            return seen;
        };
        const fire = (k, v) => {
            const el = document.querySelector(`[data-k="${k}"]`);
            if (!el) throw new Error(`找不到欄位 ${k}`);
            el.value = v; el.dispatchEvent(new Event('change'));
        };
        const isDirtyNow = () => !$('dirty').hidden;
        const drawn = async () => {await F.drawPreview(); return +document.querySelector('#pv canvas').dataset.drawn;};

        // guard-1 補前後手（紙娃娃型、wristF 有東西）、它的 body（rogue）補前手腕支點
        const roleObj = await (await fetch('/assets/json/role.json')).json();
        // 原裝／身體固定成測試假設的樣子（實際 guard-1 改穿守衛鎖甲、body-man 也不會弄壞測試）
        Object.assign(roleObj['guard-1'], {handF: 'hand-man', handB: 'hand-man', body: 'rogue', inv: {equips: ['sword-1', 'helmet_01', 'chest_01']}});
        delete roleObj['guard-1'].head;
        out.rogueN = Object.values(roleObj).filter(v => v.body === 'rogue').length;
        const origRole = JSON.stringify(roleObj, null, 2);
        // helmet_01 拿掉 x：後面打不是數字的 x 要是「沒寫的欄位不動」
        const itemObj = await (await fetch('/assets/json/item.json')).json();
        delete itemObj.helmet_01.equip.x;
        const origItem = JSON.stringify(itemObj, null, 2);
        const partObj = await (await fetch('/assets/json/part.json')).json();
        partObj.rogue.wristF = {x: -13, y: 20};
        delete partObj.rogue.neck; delete partObj.rogue.wristB;
        const origPart = JSON.stringify(partObj, null, 2);
        // 動畫用固定資料，實際 anim.json 數值常調不會弄壞測試
        const origAnim = await (await fetch('/scripts/test/fixtures/anim.json')).text();
        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        const disk = async (f) => (await (await json.getFileHandle(f)).getFile()).text();
        await write(json, 'role.json', origRole);
        await write(json, 'item.json', origItem);
        await write(json, 'part.json', origPart);
        await write(json, 'anim.json', origAnim);
        const sfxDir = await dir(proj, 'public', 'assets', 'audios', 'sfx');
        for (const n of ['sow.wav', 'pour.wav', 'note.txt']) await write(sfxDir, n, '');

        await F.setRoot(proj);
        await F.IC.ready;
        const dolls = Object.entries(JSON.parse(origRole)).filter(([, v]) => v.head || v.handF || v.handB).map(([k]) => k);
        out.defFold = [S.rid, document.querySelectorAll('#list .item').length];
        [...document.querySelectorAll('#list .group')].find(g => g.textContent.startsWith('▸'))?.dispatchEvent(new MouseEvent('click', {altKey: true, bubbles: true}));
        out.list = [document.querySelectorAll('#list .item').length, dolls.length];
        // 樹同角色分頁：kind ▸ 子分類，子分類在 .subgroups 裡；沒有右鍵選單
        const subHeads = [...document.querySelectorAll('#list .subgroups .group')].map(g => g.textContent.replace(/^[▾▸]/, ''));
        const grps = [...new Set(Object.values(JSON.parse(origRole)).filter(v => (v.head || v.handF || v.handB) && v.grp).map(v => v.grp))];
        const npc = [...document.querySelectorAll('#list .group')].find(g => g.textContent.includes('NPC（'));
        npc?.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
        out.tree = [grps.length > 0 && grps.every(g => subHeads.some(t => t.startsWith(`${g}（`))), !!npc, !document.querySelector('.ctxmenu')];

        // 選角色不帶裝備，「穿原裝」才帶入
        F.select('guard-1');
        // 「顯示 ▾」：點開跳面板、七項（錨點 grid zone 三個支點 噴發點）預設不勾、點外面收起來
        const menu = () => {document.querySelector('#pv .showbtn').click(); return document.querySelector('.showpop');};
        const outside = () => document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
        out.opts = [document.querySelector('#pv .showbtn').textContent, [...menu().querySelectorAll('input')].map(c => c.checked)];
        outside();
        out.opts.push(!document.querySelector('.showpop'));
        out.slots0 = JSON.stringify(S.slots);
        document.querySelector('#view .orig').click();
        out.slots = JSON.stringify(S.slots);
        out.drawn = await drawn();
        F.setSlot('CAT_GLOVES', 'gloves_01');
        out.gloves = [await drawn() === out.drawn - 1, JSON.stringify(S.doc['role.json'].data['guard-1'].inv.equips)];
        const dlg = $('dlgEquip');
        out.slotOpts = [...document.querySelectorAll('#view .slot')].map(s => {s.click(); const n = dlg.querySelectorAll('.tile').length; dlg.close(); return n;});
        out.slotIcons = document.querySelectorAll('#view .slot .ico.empty').length;
        document.querySelector('#view .slot[data-cat=CAT_BOOTS]').click();
        dlg.querySelector('.tile[data-id=boots_01]').click();
        out.boots = [S.slots.CAT_BOOTS, dlg.open, S.cur, document.querySelector('#view .equipname').textContent.includes('boots_01')];
        F.pickEquip('CAT_BOOTS');
        dlg.querySelector('.tile[data-id=""]').click();
        out.unequip = 'CAT_BOOTS' in S.slots;
        F.pickEquip('CAT_HELMET'); dlg.close();

        // 右鍵只選中、不開視窗
        document.querySelector('#view .slot[data-cat=CAT_CHESTPLATE]').dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
        out.rclick = [S.cur, dlg.open];
        S.cur = 'CAT_HELMET'; F.render();

        // 透明度：每格正下方一條、只影響預覽、換角色保留
        const kept = JSON.stringify(S.slots);
        out.bars = document.querySelectorAll('#view .slotcol .alphabar').length;
        const bar = document.querySelector('#view .slotcol[data-cat=CAT_HELMET] .alphabar');
        bar.value = 40; bar.dispatchEvent(new Event('input'));
        const helmA = () => F.partsOf(S.doc['role.json'].data[S.rid]).find(p => p.sprite === S.doc['item.json'].data.helmet_01.equip.sprite)?.alpha;
        out.alpha = [S.alpha.CAT_HELMET, helmA(), 'CAT_WEAPON' in S.alpha, isDirtyNow()];
        F.select('wick');
        out.keep = [JSON.stringify(S.slots) === kept, S.alpha.CAT_HELMET, document.querySelector('#view .slotcol[data-cat=CAT_HELMET] .alphabar').value];
        F.setAlpha('CAT_HELMET', 1);
        out.alpha.push('CAT_HELMET' in S.alpha);
        F.select('guard-1');

        // 部件透明度：每列最前面一條、套到預覽、換角色保留、（無）反灰
        const rows = [...document.querySelectorAll('#view tr.partrow')];
        const first = rows.map(tr => tr.firstElementChild.querySelector('.alphabar')?.dataset.alpha);
        const r0 = S.doc['role.json'].data[S.rid];
        const noneOk = rows.every(tr => tr.querySelector('.alphabar').disabled === !S.doc['part.json'].data[r0[tr.dataset.pick]]);
        const pbar = document.querySelector('#view tr.partrow[data-pick=body] .alphabar');
        pbar.value = 30; pbar.dispatchEvent(new Event('input'));
        const bodyA = () => F.partsOf(S.doc['role.json'].data[S.rid]).find(p => p.k === 'body')?.alpha;
        out.palpha = [first.join(','), noneOk, S.alpha.body, bodyA(), isDirtyNow()];
        F.select('wick');
        out.palpha.push(S.alpha.body, document.querySelector('#view tr.partrow[data-pick=body] .alphabar').value);
        F.setAlpha('body', 1);
        F.select('guard-1');

        // 改數字：裝備寫 item.json、部件寫 part.json（標共用幾個角色）、清空刪 key、undo 一起退
        fire('item.json|helmet_01|equip.y', '5');
        out.equipY = S.doc['item.json'].data.helmet_01.equip.y;
        out.shared = document.querySelector('#view .shared')?.textContent;
        fire('part.json|rogue|x', '-2');
        out.bodyX = S.doc['part.json'].data.rogue.x;
        fire('item.json|helmet_01|equip.scale', '');
        out.cleared = 'scale' in S.doc['item.json'].data.helmet_01.equip;
        fire('item.json|helmet_01|equip.x', 'abc');
        out.badNum = 'x' in S.doc['item.json'].data.helmet_01.equip;
        out.dirty = [!$('dirty').hidden, !!document.querySelector('#list .item.sel .mark')];
        F.undo(); F.undo();
        out.undo = [S.doc['item.json'].data.helmet_01.equip.y, S.doc['part.json'].data.rogue.x];
        F.redo();
        out.redo = S.doc['part.json'].data.rogue.x;

        // 下拉挑部位：八個部位都有、寫 role.json、選（無）刪 key、undo
        const pick = (k, v) => {const s = document.querySelector(`select.part[data-k="role.json|guard-1|${k}"]`); s.value = v; s.dispatchEvent(new Event('change'));};
        const g1 = () => S.doc['role.json'].data['guard-1'];
        S.doc['part.json'].data['head-wick'].name = '維克的頭';
        F.render();
        out.partName = [...document.querySelector('select.part[data-k$="|head"]').options].find(o => o.value === 'head-wick').textContent;
        delete S.doc['part.json'].data['head-wick'].name;
        F.render();
        const n0 = await drawn();
        out.partSel = [document.querySelectorAll('#view select.part').length, [...document.querySelector('select.part[data-k$="|head"]').options].every(o => !o.value || S.doc['part.json'].data[o.value]?.kind === 'head')];
        pick('head', 'head-wick');
        out.partSel.push(g1().head, await drawn() === n0 + 1);
        pick('head', '');
        out.partSel.push('head' in g1());
        F.undo(); F.undo();
        out.partSel.push('head' in g1());

        // 支點：數字欄寫 body 條目（只填 x 補上 y）、畫布拖十字一筆 undo、清空刪掉
        const rogue = () => S.doc['part.json'].data.rogue;
        const helmX = () => F.partsOf(g1()).find(p => p.sprite === S.doc['item.json'].data.helmet_01.equip.sprite)?.p.x ?? 0;
        const hx0 = helmX();
        fire('part.json|rogue|neck.x', '3');
        out.pivot = [JSON.stringify(rogue().neck)];
        out.follow = [hx0, helmX()];
        const dragB = () => {
            const cv = document.querySelector('#pv canvas'), rc = cv.getBoundingClientRect(), g = F.geo, p = g.pts.wristB;
            const at = (x, y) => ({clientX: rc.left + (g.vc.x + g.rig.x + x) * g.K, clientY: rc.top + (g.vc.y + g.rig.y + y) * g.K, pointerId: 1, bubbles: true});
            const ptr = (type, q) => cv.dispatchEvent(new PointerEvent(type, q));
            ptr('pointerdown', at(p.x, p.y)); ptr('pointermove', at(p.x + 2, p.y + 5)); ptr('pointerup', at(p.x + 2, p.y + 5));
        };
        // 支點沒勾顯示：不畫也拖不動；勾三個支點、記在 localStorage、按鈕標數量
        await F.drawPreview();
        dragB();
        out.hiddenPivot = ['wristB' in rogue()];
        {
            const p = menu();
            for (const k of ['neck', 'wristF', 'wristB']) p.querySelector(`[data-show=${k}]`).click();
            out.hiddenPivot.push(document.querySelector('#pv .showbtn').textContent, localStorage.getItem('tools.preview.show'));
            outside();
        }
        await F.drawPreview();
        dragB();
        out.pivot.push(JSON.stringify(rogue().wristB));
        F.undo();
        out.pivot.push('wristB' in rogue());
        fire('part.json|rogue|neck.x', '');
        out.pivot.push('neck' in rogue(), document.querySelectorAll('#view table.pivots tr').length - 1);
        // 支點的 a：掛在上面的跟著轉、角度疊上去；清空 a 只刪 a
        const swd = () => F.partsOf(g1()).find(p => p.sprite === S.doc['item.json'].data['sword-1'].equip.sprite)?.p;
        const a0 = swd().a ?? 0;
        fire('part.json|rogue|wristF.a', '90');
        out.rotA = [Math.round(swd().a - a0), JSON.stringify(rogue().wristF)];
        fire('part.json|rogue|wristF.a', '');
        out.rotA.push(JSON.stringify(rogue().wristF));

        // 滑過十字變粗（hover）、拖白點轉角度（Shift 吸 15°）、還沒有的支點帶上位置、一筆 undo
        await F.drawPreview();
        const cvs = () => {
            const cv = document.querySelector('#pv canvas'), rc = cv.getBoundingClientRect(), g = F.geo;
            const at = (x, y) => ({clientX: rc.left + (g.vc.x + g.rig.x + x) * g.K, clientY: rc.top + (g.vc.y + g.rig.y + y) * g.K, pointerId: 1, bubbles: true});
            const ptr = (type, q) => cv.dispatchEvent(new PointerEvent(type, q));
            // 繞十字中心從把手轉 deg 度
            const turn = (k, deg, shift = false) => {
                const c = g.pts[k], h0 = g.hds[k], r = Math.hypot(h0.x - c.x, h0.y - c.y), a = Math.atan2(h0.y - c.y, h0.x - c.x) + deg * Math.PI / 180;
                const to = at(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
                ptr('pointerdown', at(h0.x, h0.y)); ptr('pointermove', {...to, shiftKey: shift}); ptr('pointerup', to);
            };
            return {cv, g, at, ptr, turn};
        };
        {
            const {cv, g, at, ptr, turn} = cvs();
            ptr('pointermove', at(g.pts.wristF.x, g.pts.wristF.y));
            out.hover = [F.hover, cv.style.cursor];
            ptr('pointermove', at(g.hds.wristF.x, g.hds.wristF.y));
            out.hover.push(F.hover, cv.style.cursor.startsWith('url(') && cv.style.cursor.endsWith('grab'));
            cv.dispatchEvent(new PointerEvent('pointerleave', {bubbles: true}));
            out.hover.push(F.hover);
            turn('wristF', 90);
            out.rotDrag = [JSON.stringify(rogue().wristF)];
            F.undo();
            out.rotDrag.push(JSON.stringify(rogue().wristF));
        }
        await F.drawPreview();
        {
            const {turn} = cvs();
            turn('wristF', 47, true);
            out.rotDrag.push(rogue().wristF.a);
            F.undo();
        }
        await F.drawPreview();
        {
            const {turn} = cvs();
            turn('neck', 90);
            out.rotDrag.push(JSON.stringify(rogue().neck));
            F.undo();
        }

        // 畫布上的部件／裝備不理滑鼠：滑過游標不變、點／拖不選不改；部件表的列有焦點＝選它；點空白不取消
        S.cur = 'CAT_WEAPON'; F.render();
        await F.drawPreview();
        {
            const it = F.partsOf(S.doc['role.json'].data[S.rid]).find(it => it.k === 'CAT_HELMET' && it.main);
            const {f} = await F.IC.frameOf(it.sprite), s = it.p.scale ?? 1;
            const c = {x: (it.p.x ?? 0) + (0.5 - (it.p.ox ?? 0.5)) * f.w * s, y: (it.p.y ?? 0) + (0.5 - (it.p.oy ?? 1)) * f.h * s};
            const hm = () => S.doc['item.json'].data.helmet_01.equip, h0 = JSON.stringify(hm()), p0 = S.pick;
            const {at, ptr} = cvs(), cv = document.querySelector('#pv canvas');
            ptr('pointermove', at(c.x, c.y));
            out.pickUi = [cv.style.cursor];
            ptr('pointerdown', at(c.x, c.y)); ptr('pointermove', at(c.x + 2, c.y + 3)); ptr('pointerup', at(c.x + 2, c.y + 3));
            out.pickUi.push(S.pick === p0, S.cur, JSON.stringify(hm()) === h0);
        }
        document.querySelector('#view tr.partrow[data-pick=body] select').dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
        out.pickUi.push(S.pick, document.querySelector('#view tr.partrow.sel')?.dataset.pick);
        await F.drawPreview();
        {
            const {at, ptr} = cvs();
            ptr('pointerdown', at(-60, -60)); ptr('pointerup', at(-60, -60));
            out.pickUi.push(S.pick);
        }
        S.cur = 'CAT_HELMET'; F.render();

        // 武器的手腕位移：寫 equip.wristF／wristB、武器跟著移；切「武器」拖十字寫武器不寫 body、脖子拖不動；清空刪掉
        const swEq = () => S.doc['item.json'].data['sword-1'].equip;
        const sx0 = swd().x;
        S.cur = 'CAT_WEAPON'; F.render();
        fire('item.json|sword-1|equip.wristF.x', '5');
        out.wristOfs = [JSON.stringify(swEq().wristF), Math.round(swd().x - sx0), document.querySelectorAll('#view table.pivots tr:has(td.wrist)').length];
        document.querySelector('#view .dragmode [data-drag=weapon]').click();
        await F.drawPreview();
        {
            const cv = document.querySelector('#pv canvas'), rc = cv.getBoundingClientRect(), g = F.geo;
            const at = (x, y) => ({clientX: rc.left + (g.vc.x + g.rig.x + x) * g.K, clientY: rc.top + (g.vc.y + g.rig.y + y) * g.K, pointerId: 1, bubbles: true});
            const ptr = (type, q) => cv.dispatchEvent(new PointerEvent(type, q));
            const dragBy = (p) => {ptr('pointerdown', at(p.x, p.y)); ptr('pointermove', at(p.x + 2, p.y + 3)); ptr('pointerup', at(p.x + 2, p.y + 3));};
            dragBy(g.pts.wristB);
            out.wristOfs.push(JSON.stringify(swEq().wristB), 'wristB' in rogue());
            const neck0 = JSON.stringify(rogue().neck ?? null);
            dragBy(g.pts.neck);
            out.wristOfs.push(JSON.stringify(rogue().neck ?? null) === neck0);
        }
        await F.drawPreview();
        cvs().turn('wristF', 90);
        out.wristOfs.push(JSON.stringify(swEq().wristF), JSON.stringify(rogue().wristF));
        F.undo();
        F.undo();
        fire('item.json|sword-1|equip.wristF.x', '');
        out.wristOfs.push('wristF' in swEq(), 'wristB' in swEq());
        // 身體／武器十字：身體＝自己的支點、武器＝加位移；選武器後沒有能改的那件＝鎖住，拖了不寫身體
        {
            const body = () => JSON.stringify(rogue().wristF), b0 = body();
            fire('item.json|sword-1|equip.wristF.x', '5');
            document.querySelector('#view .dragmode [data-drag=weapon]').click();
            await F.drawPreview();
            const wx = F.geo.pts.wristF.x;
            document.querySelector('#view .dragmode [data-drag=body]').click();
            await F.drawPreview();
            out.crossAt = [F.geo.pts.wristF.x === rogue().wristF.x, wx - F.geo.pts.wristF.x];
            document.querySelector('#view .dragmode [data-drag=weapon]').click();
            const keep = S.slots.CAT_WEAPON;
            S.slots.CAT_WEAPON = undefined; S.cur = 'CAT_HELMET'; F.render();
            await F.drawPreview();
            const cv = document.querySelector('#pv canvas'), rc = cv.getBoundingClientRect(), g = F.geo, p = g.pts.wristF;
            const at = (d) => ({clientX: rc.left + (g.vc.x + g.rig.x + p.x + d) * g.K, clientY: rc.top + (g.vc.y + g.rig.y + p.y + d) * g.K, pointerId: 1, bubbles: true});
            cv.dispatchEvent(new PointerEvent('pointerdown', at(0))); cv.dispatchEvent(new PointerEvent('pointermove', at(4))); cv.dispatchEvent(new PointerEvent('pointerup', at(4)));
            out.crossAt.push(body() === b0, !!document.querySelector('#view .dragnone'));
            S.slots.CAT_WEAPON = keep; S.cur = 'CAT_WEAPON'; F.render();
            fire('item.json|sword-1|equip.wristF.x', '');
        }
        document.querySelector('#view .dragmode [data-drag=body]').click();
        S.cur = 'CAT_HELMET'; F.render();

        // 噴發點 equip.tip：沒勾不畫；勾了畫在預設（上緣中間）、空心；拖＝寫 [u,v]、點跟著游標、一筆 undo
        {
            const HD = await import('/tools/common/handles.js');
            await F.drawPreview();
            out.tip = [(F.geo.tips ?? []).length];
            menu().querySelector('[data-show=tip]').click(); outside();
            await F.drawPreview();
            const t0 = F.geo.tips.find(t => t.cat === 'CAT_WEAPON'), {f} = await F.IC.frameOf(swd().sprite);
            const d0 = HD.tipAt({...swd(), tip: undefined}, f.w, f.h);
            out.tip.push(!!t0, !!t0 && Math.hypot(t0.at.x - d0.x, t0.at.y - d0.y) < 0.01, 'tip' in swEq());
            const {at, ptr} = cvs();
            ptr('pointerdown', at(t0.at.x, t0.at.y)); ptr('pointermove', at(t0.at.x + 3, t0.at.y + 2)); ptr('pointerup', at(t0.at.x + 3, t0.at.y + 2));
            const tip = swEq().tip, now = tip && HD.tipAt(swd(), f.w, f.h);
            out.tip.push(Array.isArray(tip) && tip.length === 2, !!now && Math.hypot(now.x - t0.at.x - 3, now.y - t0.at.y - 2) < 1);
            F.undo();
            out.tip.push('tip' in swEq());
            menu().querySelector('[data-show=tip]').click(); outside();
        }

        // 動畫模式：pose.js 算時間軸、加影格、畫布拖拉、改名、播放暫停
        const A = () => S.doc['anim.json'].data;
        const sw = {...S.doc['part.json'].data.rogue.wristF, a: 0};
        document.querySelector('.tab[data-mode=anim]').click();
        out.animUi = [S.mode, S.aid, document.querySelectorAll('table.keys:not(.okeys) tr').length - 1, document.querySelectorAll('.timeline .mark.key:not(.okey)').length];
        const chop = F.trackOf();
        const {poseAt, trackEnd} = await import('/src/core/pose.js');
        const end = poseAt(chop, trackEnd(chop)), raised = poseAt(chop, 120);
        out.chop = [trackEnd(chop), Math.abs(end.x - sw.x) < 1e-6 && Math.abs(end.y - sw.y) < 1e-6 && Math.abs(end.angle - (sw.a ?? 0)) < 1e-6, raised.angle];
        out.playMs = [F.playMs(A().chop, chop, 150), F.playMs(A().chop, chop, 250)];
        // anim.fx：新增一筆（粒子下拉預設第一個）、時間軸兩個把手＋一條、hit～end 預覽畫藍點、刪光拿掉 fx、undo
        {
            const fx = () => A().chop.fx;
            const tl = () => [document.querySelectorAll('.timeline .mark.fx').length, document.querySelectorAll('.timeline .fxbar').length, document.querySelectorAll('table.fxs tr').length - 1];
            const cv = () => document.querySelector('#pv canvas');
            S.pids = ['t-fx'];
            F.addFx();
            out.fx = [fx()?.length, !!fx()?.[0].particle, ...tl()];
            F.setMs(200); await F.drawPreview(); out.fx.push(cv().dataset.fx ?? '');
            F.setMs(100); await F.drawPreview(); out.fx.push(cv().dataset.fx ?? '');
            F.delFx(0);
            out.fx.push('fx' in A().chop, ...tl());
            F.undo(); out.fx.push(fx()?.length);
            F.undo(); out.fx.push('fx' in A().chop);
            F.setMs(0);
            F.addSfx();
            out.sfx = [A().chop.sfx?.length, document.querySelectorAll('table.sfxs tr').length - 1];
            // 下拉：先空著、只列 wav；選了寫進去＋播一次；檔案不見標 ⚠ 保留；focus 重掃
            {
                const opts = () => [...document.querySelectorAll('table.sfxs select option')].map(o => o.textContent).join();
                const played = [], Old = window.Audio;
                window.Audio = function (src) {played.push(src); return {play: () => Promise.resolve()};};
                out.sfxSel = [opts()];
                fire('anim.json|chop|sfx.0.key', 'pour');
                out.sfxSel.push(A().chop.sfx[0].key, played.join(), opts());
                await sfxDir.removeEntry('pour.wav'); await write(sfxDir, 'new.wav', '');
                window.dispatchEvent(new Event('focus'));
                for (let i = 0; i < 50 && !opts().includes('new'); i++) await sleep(20);
                out.sfxSel.push(opts(), A().chop.sfx[0].key, document.querySelector('table.sfxs select').value, !!document.querySelector('table.sfxs .warn'));
                window.Audio = Old;
                F.undo();
            }
            F.delSfx(0);
            out.sfx.push('sfx' in A().chop);
            F.undo(); F.undo();
        }
        // 道具格也收有 equip 的 CAT_ITEM（種子袋、肥料），穿上畫在前手腕
        {
            const keep = S.slots.CAT_EQUIP, cur = S.cur;
            F.pickEquip('CAT_EQUIP');
            const ids = [...document.querySelectorAll('#dlgEquip .tile')].map(e => e.dataset.id);
            document.getElementById('dlgEquip').close();
            const wid = S.slots.CAT_WEAPON;
            F.setSlot('CAT_WEAPON', null);
            F.setSlot('CAT_EQUIP', 'seed_carrot');
            const pt = F.partsOf(S.doc['role.json'].data[S.rid]).find(p => p.sprite === 'carrot-seed');
            out.bag = [ids.includes('seed_carrot'), ids.includes('fertilizer'), ids.includes('wood'), pt?.node];
            F.setSlot('CAT_EQUIP', keep);
            F.setSlot('CAT_WEAPON', wid);
            S.cur = S.pick = cur;
            F.render();
        }
        S.aid = 'sweep'; S.target = 90; F.render();
        const down = poseAt(F.trackOf(), 120);
        S.target = 180; F.render();
        out.sweep = [trackEnd(F.trackOf()), [Math.round(down.x), Math.round(down.y), Math.round(down.angle)], document.querySelector('#pv input[type=checkbox][disabled]')?.parentElement.textContent];
        out.sweep.push([...menu().querySelectorAll('input:disabled')].map(c => c.dataset.show));
        outside();
        S.aid = 'chop'; S.target = 0; F.setMs(200); F.render();
        const addBtn = () => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('＋'))?.textContent;
        out.addBtn = [addBtn()];
        F.addKey();
        out.addKey = [A().chop.keys.map(k => k.t).join(), S.key, Math.round(A().chop.keys[1].a)];
        F.pickKey('keys', 1);
        out.addBtn.push(S.key, addBtn());
        F.addKey();
        out.addLast = [A().chop.keys.map(k => k.t).join(), S.key];
        F.undo();
        F.pickKey('keys', 1);
        dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
        out.esc = S.key;
        const ks = A().chop.keys;
        ks[1].t = 121; F.setMs(121);
        F.addKey();
        out.tight = [ks.length, $('status')?.textContent ?? ''];
        ks[1].t = 160;
        F.setMs(120); F.render();
        await F.drawPreview();
        const cv = document.querySelector('#pv canvas'), rc = cv.getBoundingClientRect(), g = F.geo;
        const at = (x, y) => ({clientX: rc.left + (g.vc.x + g.rig.x + x) * g.K, clientY: rc.top + (g.vc.y + g.rig.y + y) * g.K, pointerId: 1, bubbles: true});
        const o = g.wr;
        const ptr = (type, p) => document.querySelector('#pv canvas').dispatchEvent(new PointerEvent(type, p));
        ptr('pointerdown', at(o.x, o.y)); ptr('pointermove', at(o.x + 3, o.y - 2)); ptr('pointerup', at(o.x + 3, o.y - 2));
        const k0 = A().chop.keys[0];
        out.dragMove = [k0.x, k0.y];
        await F.drawPreview();
        const o2 = F.geo.wr, hd = F.geo.hd;
        ptr('pointerdown', at(hd.x, hd.y));
        const rr = Math.hypot(hd.x - o2.x, hd.y - o2.y), a1 = Math.atan2(hd.y - o2.y, hd.x - o2.x) + Math.PI / 2;
        const rot = {...at(o2.x + Math.cos(a1) * rr, o2.y + Math.sin(a1) * rr), shiftKey: true};
        ptr('pointermove', rot); ptr('pointerup', rot);
        out.dragRot = A().chop.keys[0].a;
        F.undo(); F.undo();
        out.dragUndo = [A().chop.keys[0].x, A().chop.keys[0].a];
        F.renameAnim('chop2');
        out.rename = [Object.keys(A()).join(), S.aid];
        F.undo();
        out.renameUndo = Object.keys(A()).join();
        // 中文名（name）：下拉「id　名稱」、清空拿掉、複製加「（複製）」、id 可以有 -
        {
            const opt = () => document.querySelector('.animbar select').selectedOptions[0].textContent;
            const id0 = S.aid = 'chop', hi0 = S.hi;
            F.render();
            fire(`anim.json|${id0}|name`, ' 測試 ');
            out.animName = [A()[id0].name, opt()];
            F.newAnim(true);
            out.animName.push(A()[S.aid].name);
            F.renameAnim('a-b');
            out.animName.push(S.aid, opt());
            while (S.hi > hi0 + 1) F.undo();
            S.aid = id0; F.render();
            fire(`anim.json|${id0}|name`, '');
            out.animName.push('name' in A()[id0], opt());
            while (S.hi > hi0) F.undo();
        }
        const I = () => S.doc['item.json'].data;
        const optNone = () => document.querySelector('.animbar select').value;
        F.setSlot('CAT_WEAPON', 'dagger-1');
        out.weaponAnim = [S.aid];
        F.setSlot('CAT_WEAPON', 'bow-1');
        out.weaponAnim.push(S.aid);
        F.setSlot('CAT_WEAPON', 'sword-1');
        out.weaponAnim.push(S.aid);
        F.setSlot('CAT_WEAPON', null);
        out.weaponAnim.push(S.aid, optNone(), !!document.querySelector('table.keys'));
        I()['sword-1'].anim = 'nope'; F.setSlot('CAT_WEAPON', 'sword-1');
        out.weaponAnim.push(S.aid, $('status')?.textContent.includes('nope'));
        delete I()['sword-1'].anim;
        F.setSlot('CAT_WEAPON', 'dagger-1');
        F.renameAnim('stab2');
        out.stabRename = [I()['dagger-1'].anim, I()['dagger-5'].anim];
        F.undo();
        out.stabRename.push(I()['dagger-1'].anim);
        S.aid = 'stab'; F.render();
        const del = F.delAnim();
        $('dlgAsk').close('ok'); await del;
        out.delAnim = [Object.keys(A()).join(), S.aid, 'anim' in I()['dagger-1'], 'anim' in I()['dagger-5'], optNone()];
        F.undo();
        out.delAnim.push(Object.keys(A()).join(), I()['dagger-1'].anim);
        F.setSlot('CAT_WEAPON', 'bow-1');
        S.aid = 'aim'; S.target = 0; F.render();
        out.aim = [trackEnd(F.trackOf()), Math.round(poseAt(F.trackOf(), 60).angle)];
        // 弓（equip.hand B）掛後手：部件在 wristB、畫在身體後面；動畫從 wristB 的支點出發；換匕首回前手
        const wpart = () => F.partsOf(F.S.doc['role.json'].data[S.rid]).find(pt => pt.k === 'CAT_WEAPON' && pt.main);
        const f0 = F.trackOf().frames[0];
        // 擺放分頁在身體後面、後手蓋住；動畫分頁（正在播）整組搬到頭前面、前手後面
        const mode0 = S.mode;
        S.mode = 'fit';
        out.bowHand = [I()['bow-1'].equip.hand, wpart().node, wpart().d < 0, wpart().d < -0.95];
        S.mode = 'anim';
        const lifted = (k) => F.partsOf(F.S.doc['role.json'].data[S.rid], true).find(pt => pt.k === k && pt.main);
        const handBPart = lifted('handB'), bowUp = lifted('CAT_WEAPON');
        out.bowLift = [bowUp.d > 1.53 && bowUp.d < 4, !handBPart || handBPart.d > bowUp.d && handBPart.d < 4];
        // 只有手離開靜止位置那段（0 < ms < 收回結束）才搬：停在 0、收回完、沒選動畫都在後面
        const ms0 = S.ms, aid0 = S.aid, tr = F.trackOf(), endMs = trackEnd(tr);
        const liftAt = (ms) => {S.ms = ms; return F.liftNow(F.trackOf());};
        out.bowLift.push(liftAt(0), liftAt(30), liftAt(endMs - 1), liftAt(endMs));
        S.aid = null;
        out.bowLift.push(F.liftNow(F.trackOf()));
        S.aid = aid0; S.ms = ms0;
        S.mode = mode0;
        F.setSlot('CAT_WEAPON', 'dagger-1');
        out.bowHand.push(wpart().node, wpart().d > 0, F.trackOf().frames[0].x !== f0.x || F.trackOf().frames[0].y !== f0.y);
        F.setSlot('CAT_WEAPON', 'bow-1');
        S.aid = 'aim'; F.render();
        // 另一隻手（otherKeys）：下排加第一格（放在播放頭、姿勢＝前手靜止）、選中後拖的是前手、數字欄寫回、刪光拿掉 otherKeys、undo 回來
        {
            const oks = () => A().aim.otherKeys, fp = F.S.doc['part.json'].data.rogue.wristF ?? {};
            const hadOther = 'otherKeys' in A().aim;
            delete A().aim.otherKeys;
            F.setMs(30); F.render();
            out.otherKeys = [!!document.querySelector('table.okeys'), document.querySelectorAll('.timeline .mark.okey').length];
            F.addKey('otherKeys');
            const k = oks()[0];
            out.otherKeys.push(oks().length, k.t, k.x === Math.round((fp.x ?? 0) * 10) / 10 && k.y === Math.round((fp.y ?? 0) * 10) / 10, S.row, S.key,
                document.querySelectorAll('.timeline .mark.okey').length, document.querySelectorAll('table.okeys tr.sel').length);
            // 支點移遠（目標 0°，不影響姿勢），免得點前手時先點到支點
            const pv0 = A().aim.pivot;
            A().aim.pivot = {x: 200, y: 200};
            await F.drawPreview();
            const g2 = F.geo, ow = g2.wr, rc2 = document.querySelector('#pv canvas').getBoundingClientRect();
            const at2 = (x, y) => ({clientX: rc2.left + (g2.vc.x + g2.rig.x + x) * g2.K, clientY: rc2.top + (g2.vc.y + g2.rig.y + y) * g2.K, pointerId: 1, bubbles: true});
            const bowKey0 = JSON.stringify(A().aim.keys), [k0x, k0y] = [oks()[0].x, oks()[0].y];
            ptr('pointerdown', at2(ow.x, ow.y)); ptr('pointermove', at2(ow.x + 4, ow.y - 2)); ptr('pointerup', at2(ow.x + 4, ow.y - 2));
            out.otherKeys.push(g2.row, Math.round((oks()[0].x - k0x) * 10) / 10, Math.round((oks()[0].y - k0y) * 10) / 10, JSON.stringify(A().aim.keys) === bowKey0);
            A().aim.pivot = pv0;
            fire('anim.json|aim|otherKeys.0.y', '-20');
            out.otherKeys.push(oks()[0].y, F.otherTrackOf().end === trackEnd(F.trackOf()) - (A().aim.back ?? 0));
            F.addKey('otherKeys');
            out.otherKeys.push(oks().length, F.otherTrackOf().end);
            F.delKey('otherKeys', 1); F.delKey('otherKeys', 0);
            out.otherKeys.push('otherKeys' in A().aim, F.otherTrackOf());
            F.undo();
            out.otherKeys.push(oks()?.length, await drawn() > 0);
            if (!hadOther) delete A().aim.otherKeys;
            F.setMs(0); F.render();
        }
        const V = F.V;
        const zin = () => document.querySelector('#pv input.zoom');
        const zset = (v) => {zin().value = v; zin().dispatchEvent(new Event('change'));};
        const zkey = (key) => {zin().dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true})); return V.zoom;};
        zset('1.41'); out.zstep = [zkey('ArrowUp')];
        zset('1.41'); out.zstep.push(zkey('ArrowDown'), zkey('ArrowDown'), zkey('ArrowUp'));
        zset('0.1'); out.zstep.push(zkey('ArrowDown'));
        zset('16'); out.zstep.push(V.zoom, zkey('ArrowUp'), zkey('ArrowUp'));
        zset('abc'); out.zstep.push(V.zoom, zin().value);
        zset('99'); out.zstep.push(V.zoom);
        const spin = (v) => {zin().value = v; zin().dispatchEvent(new Event('input')); return V.zoom;};
        zset('1.41'); out.zspin = [zin().type, spin('2.41')];
        zset('1'); out.zspin.push(spin('0.9'), spin('0.95'));
        // 真的 spinner：stepDown/stepUp 照 step 改值，1 要能往下
        const real = (dir) => {dir > 0 ? zin().stepUp() : zin().stepDown(); zin().dispatchEvent(new Event('input')); return V.zoom;};
        zset('1'); out.zspin.push(real(-1), real(1), real(1));
        zset('6'); out.zspin.push(real(-1));
        zset('6');
        await F.drawPreview();
        // 畫布鋪滿 .stage（不捲）、控制面板留在畫面上；中鍵平移；重繪（改資料）view 不動；置中＝原點回中央
        const stage = () => document.querySelector('#pv .stage');
        const ctrl = document.querySelector('#pv .ctrl').getBoundingClientRect();
        const cvr = document.querySelector('#pv canvas').getBoundingClientRect(), str = stage().getBoundingClientRect();
        const cvp = () => document.querySelector('#pv canvas');
        const mptr = (type, x, y) => cvp().dispatchEvent(new PointerEvent(type, {clientX: x, clientY: y, button: 1, pointerId: 1, bubbles: true}));
        const ox0 = V.ox, oy0 = V.oy;
        mptr('pointerdown', 100, 100); mptr('pointermove', 140, 120); mptr('pointerup', 140, 120);
        const panned = [Math.round(V.ox - ox0), Math.round(V.oy - oy0)];
        fire(`anim.json|aim|back`, '70');
        await F.drawPreview();
        const viewKept = JSON.stringify([V.zoom, V.ox, V.oy]) === JSON.stringify([6, ox0 + 40, oy0 + 20]);
        const wrc = cvp().getBoundingClientRect(), mx = Math.round(wrc.left + wrc.width / 2 + 30), my = Math.round(wrc.top + wrc.height / 2);
        const w0 = cvp().pz.toWorld({clientX: mx, clientY: my});
        cvp().dispatchEvent(new WheelEvent('wheel', {deltaY: 100, clientX: mx, clientY: my, bubbles: true, cancelable: true}));
        const w1 = cvp().pz.toWorld({clientX: mx, clientY: my});
        const wheel = [Math.abs(V.zoom - 5) < 1e-9, Math.hypot(w0.x - w1.x, w0.y - w1.y) < 1e-6];
        document.querySelector('#pv .center').click();
        out.pinned = [ctrl.bottom <= innerHeight, Math.round(cvr.width) === Math.round(str.width) && Math.round(cvr.height) === Math.round(str.height),
                      JSON.stringify(panned), viewKept, ...wheel, V.ox === 0 && V.oy === 0, JSON.parse(localStorage.getItem('tools.preview.view.fit')).zoom === V.zoom];
        F.setSlot('CAT_WEAPON', 'sword-1');
        S.mode = 'fit'; F.render();
        document.querySelector('#pv .gamezoom').click();
        await F.drawPreview();
        out.game = [V.zoom, V.zoom === Math.round(Math.min(screen.width / 1024, screen.height / 768) * 100) / 100, parseFloat(zin().value) === V.zoom];
        out.dom = document.body.innerText.includes('[object');

        // 藏頭／頭髮：少畫、記住、不改資料（共用 tools.preview.hide）
        F.select('wick'); F.wearOrig(); await F.drawPreview();
        {
            const box = (k) => document.querySelector(`#pv input[data-hide=${k}]`);
            const tick = async (k, v) => {box(k).checked = v; box(k).dispatchEvent(new Event('change')); return drawn();};
            const n0 = await drawn(), d0 = JSON.stringify(S.doc['role.json'].data.wick);
            const n1 = await tick('head', false), n2 = await tick('hair', false);
            out.hideHead = [n0 - n1, n1 - n2 >= 1, localStorage.getItem('tools.preview.hide'), JSON.stringify(S.doc['role.json'].data.wick) === d0];
            await tick('head', true); out.hideHead.push(await tick('hair', true) === n0);
        }

        // 頭盔 hideHair：戴上藏頭髮、取消勾選頭髮回來
        F.select('wick'); F.wearOrig();
        const bare = await drawn();
        S.cur = 'CAT_HELMET'; F.setSlot('CAT_HELMET', 'helmet_02');
        const hide = document.querySelector('[data-k="item.json|helmet_02|equip.hideHair"]');
        out.hair = [bare, await drawn(), !!document.querySelector('#view .hidden-hair'), hide.checked];
        hide.checked = false; hide.dispatchEvent(new Event('change'));
        out.hair.push(await drawn(), 'hideHair' in S.doc['item.json'].data.helmet_02.equip, !!document.querySelector('#view .hidden-hair'));
        F.undo();
        out.hair.push(S.doc['item.json'].data.helmet_02.equip.hideHair);

        // 手套 hideHand：勾了藏兩隻手、取消勾選手回來；只有手套格有這個勾
        F.select('wick'); F.wearOrig();
        out.hand = [!!document.querySelector('[data-k$="|equip.hideHand"]')];
        S.cur = 'CAT_GLOVES'; F.setSlot('CAT_GLOVES', 'gloves_01');
        const hh = document.querySelector('[data-k="item.json|gloves_01|equip.hideHand"]'), g0 = await drawn();
        out.hand.push(hh.checked, !!document.querySelector('#view .hidden-handF'));
        hh.checked = false; hh.dispatchEvent(new Event('change'));
        out.hand.push(await drawn() - g0 >= 2, 'hideHand' in S.doc['item.json'].data.gloves_01.equip, !!document.querySelector('#view .hidden-handF'));
        F.undo();
        out.hand.push(S.doc['item.json'].data.gloves_01.equip.hideHand);

        // 🔗 頭帶頭髮：預設關、記 localStorage；x/y/a 加差、scale 乘倍率（偏移跟著縮）、ox 不連動、一筆 undo
        {
            const P = () => S.doc['part.json'].data, hl = S.hi;
            localStorage.removeItem('tools.fit.headLink');
            F.commit(() => {Object.assign(P()['head-wick'], {scale: 0.25, x: -4, y: 4}); Object.assign(P()['hair-wick'], {scale: 0.25, x: -2, y: 2});});
            const hw = () => JSON.stringify(['scale', 'x', 'y', 'a', 'ox'].map(k => P()['hair-wick'][k] ?? null));
            const box = () => document.querySelector('#view tr.partrow[data-pick=head] .headlink input');
            out.link = [!!box(), box().checked, !document.querySelector('#view tr.partrow[data-pick=hair] .headlink')];
            fire('part.json|head-wick|x', '-3');
            out.link.push(hw());
            F.undo();
            box().checked = true; box().dispatchEvent(new Event('change'));
            out.link.push(localStorage.getItem('tools.fit.headLink'));
            const dis = (k) => document.querySelector(`[data-k="part.json|hair-wick|${k}"]`).disabled;
            out.lock = [['scale', 'x', 'y', 'a', 'ox', 'oy'].map(dis), document.querySelector('[data-k="part.json|head-wick|x"]').disabled];
            const h0 = S.hi;
            fire('part.json|head-wick|x', '-3');
            fire('part.json|head-wick|a', '10');
            fire('part.json|head-wick|scale', '0.5');
            fire('part.json|head-wick|ox', '0.3');
            out.link.push(hw(), S.hi - h0);
            F.undo(); F.undo();
            out.link.push(hw());
            // 女角：頭沒限定寫 f（第一次從基準複製），頭髮限女寫基準；反過來頭髮沒限定建 f
            F.select('mary');
            F.commit(() => {
                delete P()['head-mary'].sex; delete P()['head-mary'].f; delete P()['hair-mary'].f;
                Object.assign(P()['head-mary'], {scale: 0.25, x: -1.5, y: 2}); Object.assign(P()['hair-mary'], {scale: 0.25, x: -2, y: 4, sex: 'f'});
            });
            fire('part.json|head-mary|f.y', '3');
            out.link.push(JSON.stringify(P()['head-mary'].f), JSON.stringify(['x', 'y', 'f'].map(k => P()['hair-mary'][k] ?? null)));
            F.commit(() => {delete P()['hair-mary'].sex;});
            fire('part.json|head-mary|f.x', '-0.5');
            out.link.push(JSON.stringify(P()['hair-mary'].f), P()['hair-mary'].x);
            box().checked = false; box().dispatchEvent(new Event('change'));
            out.link.push(localStorage.getItem('tools.fit.headLink'));
            out.lock.push(document.querySelector('[data-k="part.json|hair-mary|f.x"]').disabled);
            while (S.hi > hl) F.undo();
            F.select('wick');
        }

        // 女角：scale/x/y 改的是 equip.f，第一次改從基準複製；a 還是改基準；刪除女版回到共用
        F.select('mary'); S.cur = 'CAT_HELMET'; F.setSlot('CAT_HELMET', 'helmet_02');
        const e2 = () => S.doc['item.json'].data.helmet_02.equip, base = {...e2()};
        out.sex = [!!document.querySelector('[data-k="item.json|helmet_02|equip.f.y"]'), !document.querySelector('#view .delsex')];
        fire('item.json|helmet_02|equip.f.y', '9');
        out.sex.push(JSON.stringify(e2().f) === JSON.stringify({scale: base.scale, ...(base.x !== undefined && {x: base.x}), y: 9}), e2().y === base.y);
        fire('item.json|helmet_02|equip.f.scale', '0.2');
        const mary = S.doc['role.json'].data.mary, neckY = S.doc['part.json'].data[mary.body].neck?.y ?? 0;
        out.sex.push(e2().f.scale, F.partsOf(mary).find(p => p.sprite === e2().sprite).p.y - neckY);
        document.querySelector('#view .delsex').click();
        out.sex.push('f' in e2());
        F.undo(); F.undo(); F.undo();
        out.sex.push('f' in e2());
        // 女角調支點：寫 body 條目的基準、不建 f（男女各有自己的身體）
        const mb = () => S.doc['part.json'].data[S.doc['role.json'].data.mary.body];
        const mbF = JSON.stringify(mb().f ?? null), mbX = mb().wristB?.x ?? 0;
        fire(`part.json|${S.doc['role.json'].data.mary.body}|wristB.x`, String(mbX + 1));
        out.sex.push(mb().wristB.x === mbX + 1, JSON.stringify(mb().f ?? null) === mbF);
        F.undo();

        // 限定 sex：限女的裝備女角改基準（不建 f）；限男的裝備格挑選只列符合的、穿著的不符標 ⚠；部位下拉同理
        const hb = S.hi;
        F.commit(() => {S.doc['item.json'].data.helmet_02.sex = 'f';});
        out.only = [!document.querySelector('[data-k="item.json|helmet_02|equip.f.y"]'), document.querySelector('#view .sexnote')?.textContent.includes('限女')];
        fire('item.json|helmet_02|equip.y', '5');
        out.only.push(e2().y, 'f' in e2());
        F.commit(() => {S.doc['item.json'].data.helmet_02.sex = 'm'; S.doc['item.json'].data.helmet_01.sex = 'm';});
        out.only.push(!!document.querySelector('#view .equipname .sexwarn'));
        F.pickEquip('CAT_HELMET');
        const labs = [...document.querySelectorAll('#dlgEquip .tile')].map(t => [t.dataset.id, t.querySelector('.lab').textContent]);
        $('dlgEquip').close();
        out.only.push(!labs.some(([id]) => id === 'helmet_01'), labs.find(([id]) => id === 'helmet_02')?.[1].startsWith('⚠'));
        const mh = S.doc['role.json'].data.mary.hair, oh = Object.keys(S.doc['part.json'].data).find(p => S.doc['part.json'].data[p].kind === 'hair' && p !== mh);
        F.commit(() => {S.doc['part.json'].data[mh].sex = 'm'; S.doc['part.json'].data[oh].sex = 'm';});
        const hs = document.querySelector('select.part[data-k="role.json|mary|hair"]');
        out.only.push(![...hs.options].some(o => o.value === oh), [...hs.options].find(o => o.value === mh)?.textContent.startsWith('⚠'), !!hs.closest('tr').querySelector('.sexwarn'));
        while (S.hi > hb) F.undo();
        F.select('guard-1'); F.wearOrig(); S.cur = 'CAT_HELMET'; F.render();

        // 背景色：純色鋪滿、記 localStorage、棋盤格按鈕恢復
        const corner = async () => {await F.drawPreview(); const c = document.querySelector('#pv canvas'); return [...c.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3).join();};
        const bgIn = document.querySelector('#pv input.bg');
        bgIn.value = '#ff0000'; bgIn.dispatchEvent(new Event('change'));
        out.bg = [await corner(), localStorage.getItem('tools.fit.bg'), document.querySelector('#pv .bgchk').disabled];
        document.querySelector('#pv .bgchk').click();
        out.bg.push(await corner(), localStorage.getItem('tools.fit.bg'), document.querySelector('#pv .bgchk').disabled);

        // 存檔：只寫有改的檔；外部修改合併
        const seen = await save();
        out.saved = [seen.length, JSON.parse(await disk('part.json')).rogue.x, (await disk('item.json')) === origItem, $('dirty').hidden];
        const ext = JSON.parse(await disk('item.json'));
        ext.boots_01.gold = 999;
        await write(json, 'item.json', JSON.stringify(ext, null, 2));
        fire('item.json|helmet_01|equip.y', '7');
        const seen2 = await save('merge');
        const after = JSON.parse(await disk('item.json'));
        out.merge = [seen2.length, after.boots_01.gold, after.helmet_01.equip.y];
        return out;
    });

    // 空白欄位 ↑ 從 placeholder（oy 預設 1）起跳，不是從 0
    const oy = '[data-k="item.json|helmet_01|equip.oy"]';
    await t.page.evaluate((sel) => {const el = document.querySelector(sel); el.value = ''; el.dispatchEvent(new Event('change'));}, oy);
    await t.page.focus(oy);
    await t.page.keyboard.press('ArrowUp');
    await t.page.keyboard.press('Tab');
    const stepPh = await t.page.evaluate(() => window.__fit.S.doc['item.json'].data.helmet_01.equip.oy);

    // 中間欄把手：拖寬記住、預覽吃剩下（夾在 min-width）、中間最少 200、雙擊恢復自動
    const mid = await t.page.evaluate(() => {
        const view = document.getElementById('view'), pv = document.getElementById('pv'), grip = document.querySelector('.mid-grip');
        const W = (el) => Math.round(el.getBoundingClientRect().width);
        const drag = (dx) => {
            const x = grip.getBoundingClientRect().left;
            for (const [type, cx] of [['pointerdown', x], ['pointermove', x + dx], ['pointerup', x + dx]])
                grip.dispatchEvent(new PointerEvent(type, {clientX: cx, button: 0, pointerId: 1, bubbles: true}));
        };
        const out = {};
        const v0 = W(view);
        drag(-50);
        out.drag = [W(view) === v0 - 50, localStorage.getItem('tools.mid.fit') === String(v0 - 50), pv.getBoundingClientRect().right === document.querySelector('main').getBoundingClientRect().right];
        drag(5000);
        out.max = Math.round(W(pv)) === Math.round(parseFloat(getComputedStyle(pv).minWidth));
        drag(-5000);
        out.min = W(view);
        grip.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        out.reset = [view.style.width, pv.style.flex, localStorage.getItem('tools.mid.fit')];
        return out;
    });

    t.eq('中間欄拖窄：寬度記住、預覽吃剩下', JSON.stringify(mid.drag), JSON.stringify([true, true, true]));
    t.check('中間欄拖到底：預覽留 min-width', mid.max);
    t.eq('中間欄最少 200', mid.min, 200);
    t.eq('雙擊恢復自動、清掉記憶', JSON.stringify(mid.reset), JSON.stringify(['', '', null]));
    t.eq('一打開不選角色、左欄全部摺起來', JSON.stringify(r.defFold), JSON.stringify([null, 0]));
    t.check('清單只列紙娃娃型角色', r.list[0] === r.list[1], JSON.stringify(r.list));
    t.eq('樹同角色分頁：kind ▸ 子分類、沒有右鍵選單', JSON.stringify(r.tree), JSON.stringify([true, true, true]));
    t.eq('「顯示 ▾」七項預設不勾、點外面收起來', JSON.stringify(r.opts), JSON.stringify(['顯示（0）▾', Array(7).fill(false), true]));
    t.eq('支點沒勾顯示拖不動；勾三個記住', JSON.stringify(r.hiddenPivot), JSON.stringify([false, '顯示（3）▾', '{"neck":true,"wristF":true,"wristB":true}']));
    t.eq('選角色不帶原裝', r.slots0, '{}');
    t.eq('穿原裝', r.slots, JSON.stringify({CAT_WEAPON: 'sword-1', CAT_HELMET: 'helmet_01', CAT_CHESTPLATE: 'chest_01'}));
    t.eq('右鍵只選中該格、不開視窗', JSON.stringify(r.rclick), JSON.stringify(['CAT_CHESTPLATE', false]));
    t.eq('每格正下方一條透明度', r.bars, 6);
    t.eq('透明度：只改那格、預覽套用、不算修改', JSON.stringify(r.alpha.slice(0, 4)), JSON.stringify([0.4, 0.4, false, false]));
    t.eq('換角色裝備、透明度保留', JSON.stringify(r.keep), JSON.stringify([true, 0.4, '40']));
    t.eq('透明度 100% 刪掉', r.alpha[4], false);
    t.eq('部件每列最前面一條透明度', r.palpha[0], 'body,shoes,cloth,head,hair,hat,handF,handB');
    t.check('部件沒挑（無）的透明度反灰', r.palpha[1]);
    t.eq('部件透明度：預覽套用、不算修改、換角色保留', JSON.stringify(r.palpha.slice(2)), JSON.stringify([0.3, 0.3, false, 0.3, '30']));
    t.check('預覽畫出部件與裝備', r.drawn >= 4, `${r.drawn}`);
    t.check('換上手套多畫一張、藏兩隻手', r.gloves[0]);
    t.eq('換裝不寫回 inv.equips', r.gloves[1], JSON.stringify(['sword-1', 'helmet_01', 'chest_01']));
    t.check('挑選視窗只列有 equip 的道具（含卸下）', r.slotOpts.every(n => n >= 2), JSON.stringify(r.slotOpts));
    t.eq('只有靴子格、道具格是空的剪影', r.slotIcons, 2);
    t.eq('點 icon 穿上、關窗、選中該格', JSON.stringify(r.boots), JSON.stringify(['boots_01', false, 'CAT_BOOTS', true]));
    t.eq('卸下', r.unequip, false);
    t.eq('改裝備寫 item.json', r.equipY, 5);
    t.eq('改部件寫 part.json', r.bodyX, -2);
    t.eq('部位標共用幾個角色', r.shared, `（共用 ${r.rogueN} 個角色）`);
    t.eq('支點：只填 x 補 y、拖十字寫 body、undo、清空刪掉、三列', JSON.stringify(r.pivot), JSON.stringify(['{"x":3,"y":0}', '{"x":2,"y":5}', false, false, 3]));
    t.eq('支點 a：武器跟著轉、清空 a 只刪 a', JSON.stringify(r.rotA), JSON.stringify([90, '{"x":-13,"y":20,"a":90}', '{"x":-13,"y":20}']));
    t.eq('身體／武器十字：各畫各的位置、沒東西可改時鎖住不寫身體', JSON.stringify(r.crossAt), JSON.stringify([true, 5, true, true]));
    t.eq('武器手腕位移：寫 equip、武器跟著移、兩列、拖十字寫武器、脖子不動、清空刪掉', JSON.stringify(r.wristOfs), JSON.stringify(['{"x":5}', 5, 2, '{"x":2,"y":3}', false, true, '{"x":5,"a":90}', '{"x":-13,"y":20}', false, false]));
    t.eq('噴發點：沒勾不畫、勾了在預設位置、拖寫 equip.tip 跟著游標、一筆 undo', JSON.stringify(r.tip), JSON.stringify([0, true, true, false, true, true, false]));
    t.eq('畫布上的部件不理滑鼠：游標不變、點拖不選不改；表格列選身體、點空白不取消',
        JSON.stringify(r.pickUi), JSON.stringify(['', true, 'CAT_WEAPON', true, 'body', 'body', 'body']));
    t.eq('滑過十字／把手 hover、游標、移出清掉', JSON.stringify(r.hover), JSON.stringify(['wristF', 'move', 'wristF', true, null]));
    t.eq('拖白點轉 90°、undo、Shift 吸 45、沒有的支點帶上位置', JSON.stringify(r.rotDrag), JSON.stringify(['{"x":-13,"y":20,"a":90}', '{"x":-13,"y":20}', 45, '{"x":0,"y":0,"a":90}']));
    t.eq('頭盔數字相對 neck：移支點跟著走', JSON.stringify(r.follow), JSON.stringify([0, 3]));
    t.eq('下拉挑部位：有名稱顯示「名稱（id）」', r.partName, '維克的頭（head-wick）');
    t.eq('下拉挑部位：八個、只列同 kind、寫 role.json 多畫一張、（無）刪 key、undo',JSON.stringify(r.partSel), JSON.stringify([8, true, 'head-wick', true, false, false]));
    t.eq('清空刪 key', r.cleared, false);
    t.eq('不是數字不寫', r.badNum, false);
    t.check('未存標記', r.dirty[0] && r.dirty[1]);
    t.eq('undo 跨兩個檔', JSON.stringify(r.undo), JSON.stringify([5, undefined]));
    t.eq('redo', r.redo, -2);
    t.eq('動畫分頁：劍沒寫 anim 用預設 chop、表格與時間軸各 2 格', JSON.stringify(r.animUi), JSON.stringify(['anim', 'chop', 2, 2]));
    t.eq('anim.sfx：新增一筆、表格一列、刪光拿掉', JSON.stringify(r.sfx), '[1,1,false]');
    t.eq('音效下拉：先空著、選了就播、找不到的檔標 ⚠ 保留、focus 重掃', JSON.stringify(r.sfxSel), JSON.stringify([
        '（選音效）,pour,sow', 'pour', '/assets/audios/sfx/pour.wav', 'pour,sow', 'pour ⚠,new,sow', 'pour', 'pour', true]));
    t.eq('道具格列得到種子袋、肥料（沒 equip 的不列），畫在前手腕', JSON.stringify(r.bag), '[true,true,false,"wristF"]');
    t.eq('anim.fx：新增一筆、時間軸把手×2＋條、表格一列、hit～end 畫藍點、之前不畫、刪光拿掉 fx、undo 兩次',
        JSON.stringify(r.fx), JSON.stringify([1, true, 2, 1, 1, '1', '', false, 0, 0, 0, 1, false]));
    t.eq('下劈總長 200+收回 150', r.chop[0], 350);
    t.check('下劈結束回到原姿勢', r.chop[1]);
    t.eq('舉劍 -90°', r.chop[2], -90);
    t.eq('播放：ready 停 100ms', JSON.stringify(r.playMs), JSON.stringify([120, 150]));
    t.eq('橫掃總長 420+150', r.sweep[0], 570);
    t.eq('橫掃目標朝下：起手繞支點轉 90°', JSON.stringify(r.sweep[1]), JSON.stringify([14, 0, 45]));
    t.eq('動畫模式翻面反灰', r.sweep[2], '翻面');
    t.eq('動畫模式顯示選單的三個支點反灰', JSON.stringify(r.sweep[3]), JSON.stringify(['neck', 'wristF', 'wristB']));
    t.check('新增影格：選 #2 插在它跟前一格中間、選中新格、角度取補間', r.addKey[0] === '120,160,200' && r.addKey[1] === 1 && r.addKey[2] > -90 && r.addKey[2] < 75, JSON.stringify(r.addKey));
    t.eq('新增影格按鈕：選了／取消選取後的文字', JSON.stringify(r.addBtn), JSON.stringify(['＋ 插在 #2 之前', -1, '＋ 新增影格（最後）']));
    t.eq('沒選影格：接在最後＋back/2、選中新格', JSON.stringify(r.addLast), JSON.stringify(['120,160,200,275', 3]));
    t.eq('Esc 取消選取', r.esc, -1);
    t.check('間隔太小插不進去、提示', r.tight[0] === 3 && r.tight[1].includes('間隔太小'), JSON.stringify(r.tight));
    t.check('拖武器改選中影格位置', r.dragMove[0] === -10 && r.dragMove[1] === 4, JSON.stringify(r.dragMove));
    t.eq('拖把手轉 90°（Shift 吸 15°）', r.dragRot, 0);
    t.eq('拖拉各一筆 undo', JSON.stringify(r.dragUndo), JSON.stringify([-13, -90]));
    t.eq('動畫中文名：下拉顯示、複製、id 可用 -、清空', JSON.stringify(r.animName),
        JSON.stringify(['測試', 'chop　測試', '測試（複製）', 'a-b', 'a-b　測試（複製）', false, 'chop']));
    t.eq('改名保留順序', JSON.stringify(r.rename), JSON.stringify(['chop2,sweep,stab,aim', 'chop2']));
    t.eq('改名可 undo', r.renameUndo, 'chop,sweep,stab,aim');
    t.eq('換武器切動畫：匕首 stab、弓預設 aim、劍預設 chop、空手（無）隱藏編輯區、anim 不存在（無）＋提示',
        JSON.stringify(r.weaponAnim), JSON.stringify(['stab', 'aim', 'chop', null, '', false, null, true]));
    t.eq('改名連帶改道具 anim、undo 一起退', JSON.stringify(r.stabRename), JSON.stringify(['stab2', 'stab2', 'stab']));
    t.eq('刪除動畫：停在（無）、清掉道具 anim、undo 一起退', JSON.stringify(r.delAnim),
        JSON.stringify(['chop,sweep,aim', null, false, false, '', 'chop,sweep,stab,aim', 'stab']));
    t.eq('瞄準：總長 60+60、正右方 0°', JSON.stringify(r.aim), JSON.stringify([120, 0]));
    t.eq('另一隻手（otherKeys）：下排加第一格在播放頭＋前手靜止姿勢、選中、拖的是前手不動弓、數字寫回、end 同弓那排、刪光拿掉、undo 回來、預覽照畫',
        JSON.stringify(r.otherKeys), JSON.stringify([true, 0, 1, 30, true, 'otherKeys', 0, 1, 1, 'otherKeys', 4, -2, true, -20, true, 2, 60, false, null, 1, true]));
    t.eq('動畫分頁：後手那組搬到頭前面、前手後面（後手仍蓋住弓）；只有 0 < ms < 收回結束 才搬、沒選動畫不搬',
        JSON.stringify(r.bowLift), JSON.stringify([true, true, false, true, true, false, false]));
    t.eq('弓掛後手：wristB、身體後面、後手蓋住；換匕首回前手、動畫起點換到前手腕', JSON.stringify(r.bowHand), JSON.stringify(['B', 'wristB', true, true, 'wristF', true, true]));
    t.eq('預覽：控制面板留在畫面上、畫布鋪滿、中鍵平移、重繪 view 不動、滾輪以游標為中心、置中、記住', JSON.stringify(r.pinned), JSON.stringify([true, true, '[40,20]', true, true, true, true, true]));
    t.check('「遊戲」按鈕填入螢幕算出的倍率', r.game[0] > 0 && r.game[1] && r.game[2], JSON.stringify(r.game));
    t.eq('倍率 ↑↓ 吸格、夾範圍、亂打恢復', JSON.stringify(r.zstep), JSON.stringify([2, 1, 0.9, 1, 0.1, 16, 20, 20, 20, '20', 20]));
    t.eq('藏頭少一張、藏頭髮再少、記住、不改資料、勾回來恢復', JSON.stringify(r.hideHead), JSON.stringify([1, true, '{"head":true,"hair":true}', true, true]));
    t.eq('倍率上下三角形也吸格', JSON.stringify(r.zspin), JSON.stringify(['number', 2, 0.9, 1, 0.9, 1, 2, 5]));
    t.eq('畫面沒有 [object …]', r.dom, false);    const [bare, helm, hint, chk, off, key, hint2, undone] = r.hair;
    t.check('hideHair 頭盔：頭髮換成頭盔、張數不變、有提示、勾選框打勾', helm === bare && hint && chk, JSON.stringify(r.hair));
    t.check('取消藏頭髮：多畫頭髮、刪 key、提示消失', off === helm + 1 && !key && !hint2, JSON.stringify(r.hair));
    t.eq('hideHand 手套：只有手套格有勾、勾著藏手、取消多畫兩隻手、刪 key、undo 回來', JSON.stringify(r.hand), JSON.stringify([false, true, true, true, false, false, true]));
    t.eq('藏頭髮可 undo', undone, true);
    t.eq('🔗 頭帶頭髮：預設關、記住、差值／倍率、ox 不連動、一筆 undo、女角各走各的規則', JSON.stringify(r.link), JSON.stringify([
        true, false, true, '[0.25,-2,2,null,null]', '1',
        '[0.5,1,0,10,null]', 4, '[0.25,-1,2,10,null]',
        '{"scale":0.25,"x":-1.5,"y":3}', '[-2,5,null]',
        '{"scale":0.25,"x":-1,"y":5}', -2, null]));
    t.eq('🔗 連動時頭髮 scale/x/y/a 鎖住、ox/oy 跟頭照常；關掉解鎖', JSON.stringify(r.lock),
        JSON.stringify([[true, true, true, true, false, false], false, false]));
    t.eq('女角改 equip.f（從基準複製、基準不動）、預覽套 f、刪除女版、undo、支點寫基準不建 f', JSON.stringify(r.sex), JSON.stringify([true, true, true, true, 0.2, 9, false, false, true, true]));
    t.eq('限定：限女改基準不建 f；限男穿著標 ⚠、挑選只列符合的；部位下拉同理',
         JSON.stringify(r.only), JSON.stringify([true, true, 5, false, true, true, true, true, true, true]));
    t.eq('背景色：純色、記住、棋盤格恢復', JSON.stringify(r.bg), JSON.stringify(['255,0,0', '#ff0000', false, '34,36,40', null, true]));
    t.check('只存有改的檔', r.saved[0] === 0 && r.saved[1] === -2 && !r.saved[2] && r.saved[3], JSON.stringify(r.saved));
    t.eq('外部修改合併', JSON.stringify(r.merge), JSON.stringify([1, 999, 7]));
    t.eq('空白欄位 ↑ 從預設值起跳（ox/oy 步進＝設定的 o 0.05）', stepPh, 1.05);
});
