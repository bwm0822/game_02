// 能力編輯器（tools/ability）：透過 window.__ab 直接呼叫，OPFS 當假的專案資料夾（public/assets/json）
import {run} from './harness.mjs'

run('ability', async t => {
    // 畫布在中間欄，太窄的話節點會捲到看不到，elementFromPoint 找不到
    await t.page.setViewport({width: 1600, height: 900});
    await t.page.goto(new URL('tools/ability/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__ab);

    const r = await t.page.evaluate(async () => {
        const ab = window.__ab, S = ab.S, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        // 跑 fn，跳出的對話框依序回答；answer 是字串（按鈕值）或 (dialog) => 按鈕值（先填輸入框）
        const flow = async (fn, ...answers) => {
            let done = false;
            const p = Promise.resolve(fn()).finally(() => {done = true;}), seen = [];
            while (!done)
            {
                if ($('dlgAsk').open)
                {
                    seen.push($('dlgAsk').textContent);
                    const a = answers.shift() ?? 'cancel';
                    $('dlgAsk').close(typeof a === 'function' ? a($('dlgAsk')) : a);
                }
                await sleep(20);
            }
            await p;
            return seen;
        };
        const save = (...answers) => flow(() => ab.save(), ...answers);

        const FILES = ['ability.json', 'ab_tree.json', 'local.json', 'role.json'];
        const orig = {};
        for (const f of FILES) orig[f] = await (await fetch(`/assets/json/${f}`)).text();
        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        const disk = async (f) => (await (await json.getFileHandle(f)).getFile()).text();
        for (const f of FILES) await write(json, f, orig[f]);
        await write(await dir(proj, 'public', 'assets', 'maps'), 'x.json', JSON.stringify({objs: [{props: {ability: 'fireball'}}, {name: 'fireball_2'}]}));
        await write(await dir(proj, 'src'), 'x.js', 'const a = 1;\nconst ab = "fireball";\n');
        await write(await dir(proj, 'src', 'old'), 'y.js', 'fireball');

        await ab.setAssets(proj);
        await ab.IC.ready;
        out.load = [Object.keys(S.doc['ability.json'].data).length, Object.keys(S.doc['ab_tree.json'].data).length, !!S.assets.root];
        out.warns = ab.validateAll();
        out.firstTree = S.tree;
        out.listTrees = document.querySelectorAll('#list .item[data-tree]:not(.uncat)').length;
        out.uncatRow = document.querySelector('#list .item.uncat')?.textContent;
        out.listText = [...$('list').childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent);

        // 畫布：Fire 樹的節點跟連線（fireballvolley←fireball、combustion←volley+firewall、meteorshower←combustion，加上 3 條子節點上方短線）
        ab.selectTree('Fire');
        out.nodes = document.querySelectorAll('#view .node').length;
        out.links = document.querySelectorAll('#view svg.links polyline.link').length;
        const fb = document.querySelector('#view .node[data-id="fireball"]');
        out.nodePos = [fb.style.left, fb.style.top];
        fb.click();
        out.sel = [S.sel, S.tree];
        out.formHead = document.querySelector('#pv .bigid')?.textContent;
        out.refsRow = document.querySelector('#pv .refs')?.textContent;
        ab.select('fireballvolley');
        out.refsRow2 = document.querySelector('#pv .refs')?.textContent;
        // cast／travel／fx 在特效框，不進其他欄位
        ab.select('fireball');
        out.other = [...document.querySelectorAll('#pv .box .bar')].find(b => b.textContent.includes('其他欄位'))?.querySelector('.dim').textContent;

        // 改欄位：只有 ability.json 變、key 位置不動
        const fire = (el, v) => {el.value = v; el.dispatchEvent(new Event('change'));};
        fire(document.querySelector('#pv [data-k="cd"]'), '4');
        out.cd = S.doc['ability.json'].data.fireball.cd;
        out.keyOrder = Object.keys(S.doc['ability.json'].data.fireball).join() === Object.keys(JSON.parse(orig['ability.json']).fireball).join();
        out.dirtyMark = !!document.querySelector('#list .item[data-tree="Fire"] .dirty');
        // 清空 → 刪 key
        fire(document.querySelector('#pv [data-k="range"]'), '');
        out.cleared = 'range' in S.doc['ability.json'].data.fireball;
        ab.undo();
        out.undo = S.doc['ability.json'].data.fireball.range;

        // 樹名寫進 local.json
        fire(document.querySelector('#view [data-k="tree.Fire.lab"]'), '火焰');
        out.treeLab = JSON.parse(JSON.stringify(S.doc['local.json'].data.Fire));
        // 清空樹名：key 整個拿掉、出現警告
        fire(document.querySelector('#view [data-k="tree.Fire.lab"]'), '');
        out.treeLabGone = 'Fire' in S.doc['local.json'].data;
        out.treeLabWarn = ab.validateTree('Fire').some(w => w.includes('沒有名稱'));
        ab.undo();
        out.treeLabUndo = S.doc['local.json'].data.Fire.lab;

        // 存檔：有改的檔才寫，沒改的 ab_tree.json 原封不動
        await save();
        out.saved = [JSON.parse(await disk('ability.json')).fireball.cd, JSON.parse(await disk('local.json')).Fire.lab, (await disk('ab_tree.json')) === orig['ab_tree.json']];
        out.clean = !$('dirty').hidden;

        // 外部修改合併：外面改了 heal，這裡改 fireball
        const ext = JSON.parse(await disk('ability.json'));
        ext.heal.cd = 99;
        await write(json, 'ability.json', JSON.stringify(ext, null, 2));
        ab.set('fireball', ['cd'], 5);
        let seen = await save('merge');
        const m = JSON.parse(await disk('ability.json'));
        out.merge = [seen.length, m.heal.cd, m.fireball.cd];

        // 樹的檢查：疊格、不存在的技能、同一技能在兩棵樹
        ab.commit(() => {const tr = S.doc['ab_tree.json'].data; tr.Fire.push({id: 'nope', x: 0, y: 0}); tr.Ice.push({id: 'fireball', x: 9, y: 9});});
        out.treeWarns = ab.validateTree('Fire');
        out.orphanWarn = ab.validate('heal').length;
        ab.undo();

        // 不在樹上的技能列在左欄最後
        ab.commit(() => {const tr = S.doc['ab_tree.json'].data; tr.Support = tr.Support.filter(n => n.id !== 'heal');});
        out.orphan = [...document.querySelectorAll('#list .item[data-id]')].map(e => e.dataset.id);
        out.orphanAbWarn = ab.validate('heal').includes('不在任何一棵樹上');
        ab.undo();

        // 搜尋
        $('search').value = '火'; $('search').dispatchEvent(new Event('input'));
        out.search = [...document.querySelectorAll('#list .item[data-id]')].map(e => e.dataset.id);
        $('search').value = ''; $('search').dispatchEvent(new Event('input'));

        // ---------- 畫布編輯 ----------
        const {CELL} = ab;
        const node = (id) => document.querySelector(`#view .node[data-id="${id}"]`);
        const fireAt = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true}));
        const mid = (el) => {const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];};
        const drag = (id, dx, dy) => {const el = node(id), [x, y] = mid(el); fireAt(el, 'pointerdown', x, y); fireAt(el, 'pointermove', x + dx, y + dy); fireAt(el, 'pointerup', x + dx, y + dy);};
        const tnode = (t, id) => S.doc['ab_tree.json'].data[t].find(n => n.id === id);
        const refs = (id) => S.doc['ability.json'].data[id].refs;
        ab.selectTree('Fire');

        // 拖節點：吸附到格子、key 順序不變
        drag('fireballvolley', 3, CELL + 10);
        out.drag = [tnode('Fire', 'fireballvolley').x, tnode('Fire', 'fireballvolley').y, Object.keys(tnode('Fire', 'fireballvolley')).join(), S.sel];
        // 小於 4px 不算拖
        const h0 = S.hi;
        drag('fireballvolley', 2, 1);
        out.tiny = S.hi === h0;
        // 拖到有人的格子：不動
        drag('fireballvolley', 2 * CELL, -3 * CELL);
        out.occupied = [tnode('Fire', 'fireballvolley').x, tnode('Fire', 'fireballvolley').y, $('status').textContent];
        // 拖到畫布左邊外面（還在中間欄）：夾在 0
        drag('meteorshower', -(ab.M + 1.5 * CELL + 6), 0);
        out.clamp = tnode('Fire', 'meteorshower').x;
        ab.undo(); ab.undo();
        out.dragUndo = [tnode('Fire', 'fireballvolley').y, tnode('Fire', 'meteorshower').x];

        // 拉線：firewall 的把手拉到 meteorshower → meteorshower 多一個前置
        const handle = node('firewall').querySelector('.handle');
        const [hx, hy] = mid(handle), [mx, my] = mid(node('meteorshower'));
        fireAt(handle, 'pointerdown', hx, hy);
        fireAt(handle, 'pointermove', mx, my);
        out.temp = !!document.querySelector('#view polyline.temp');
        fireAt(handle, 'pointerup', mx, my);
        out.addRef = [JSON.stringify(refs('meteorshower')), !!document.querySelector('#view polyline.temp'), S.link && `${S.link.ref}>${S.link.child}`];
        out.linkSel = !!document.querySelector('#view g[data-link="firewall>meteorshower"] polyline.link.sel');
        // 重複拉不會加第二次
        ab.addRef('meteorshower', 'firewall');
        out.dupRef = refs('meteorshower').length;
        // 拉到空白：不改
        const n0 = S.hi;
        fireAt(handle, 'pointerdown', hx, hy); fireAt(handle, 'pointerup', 5, 5);
        out.dropNowhere = S.hi === n0;
        // 點線選取、Del 刪掉（等拖曳後吃 click 的時間過去）
        await sleep(350);
        S.link = null; ab.render();
        document.querySelector('#view g[data-link="firewall>meteorshower"] polyline.hit').dispatchEvent(new MouseEvent('click', {bubbles: true}));
        out.clickLink = S.link && `${S.link.ref}>${S.link.child}`;
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete', bubbles: true}));
        out.delRef = [JSON.stringify(refs('meteorshower')), S.link];
        // 刪掉最後一個前置：refs 整個拿掉、短線也不畫
        ab.removeRef('fireballvolley', 'fireball');
        out.delLast = ['refs' in S.doc['ability.json'].data.fireballvolley, document.querySelectorAll('#view svg.links polyline.link').length];
        ab.undo(); ab.undo(); ab.undo();
        out.refUndo = [JSON.stringify(refs('meteorshower')), JSON.stringify(refs('fireballvolley'))];

        // 前置不在上面：警告、線標紅
        ab.moveNode('meteorshower', 3, 2);
        out.badLink = [ab.validate('meteorshower').some(w => w.includes('沒有在上面')), !!document.querySelector('#view g[data-link="combustion>meteorshower"] polyline.link.bad')];
        ab.undo();
        out.badLinkUndo = ab.validate('meteorshower').length;
        // 繞圈、跨樹
        ab.addRef('fireball', 'meteorshower');
        out.cycle = ab.validate('fireball').some(w => w.includes('繞成一圈'));
        ab.undo();
        for (let i = 0; i < 100 && !S.particles.length; i++) await sleep(20);
        ab.set('fireball', ['fx', 'particle'], 'nope-p');
        out.ptWarn = [ab.validate('fireball').some(w => w.includes('fx.particle 在 particle.json 沒有：nope-p')), ab.validate('fireball').filter(w => w.includes('particle')).length];
        ab.undo();
        ab.addRef('fireball', 'icebolt');
        out.cross = ab.validate('fireball').some(w => w.includes('在別棵樹（Ice）'));
        ab.undo();
        out.final = ab.validateAll().length;

        // ---------- hits／effects 卡片、說明預覽 ----------
        const A = () => S.doc['ability.json'].data;
        ab.select('fireball');
        S.open.hits = S.open.effects = true; ab.render();
        out.cards = [...document.querySelectorAll('#pv .box:not(.fxbox) .card .sum')].map(e => e.textContent);
        fire(document.querySelector('#pv [data-k="hits.0.pow"]'), '2');
        out.hitPow = A().fireball.hits[0].pow;
        ab.addCard('fireball', 'hits');
        out.addHit = [A().fireball.hits.length, JSON.stringify(A().fireball.hits[1]), document.querySelectorAll('#pv .box:not(.fxbox) .card').length];
        // 卡片不認識的 key 在額外欄位
        ab.commit(() => {A().fireball.hits[1].zz = 1;});
        out.hitRaw = !!document.querySelector('#pv details[open] [data-k="hits.1.#raw"], #pv details[open] .je');
        ab.delCard('fireball', 'hits', 1);
        ab.delCard('fireball', 'hits', 0);
        out.delHits = 'hits' in A().fireball;
        ab.undo(); ab.undo(); ab.undo(); ab.undo(); ab.undo();
        out.hitsUndo = JSON.stringify(A().fireball.hits) === JSON.stringify(JSON.parse(orig['ability.json']).fireball.hits);
        // 加欄位選 effects：直接加一張卡
        ab.select('heal');
        const addSel = [...document.querySelectorAll('#pv select')].find(s => [...s.options].some(o => o.value === 'effects'));
        addSel.value = 'effects'; addSel.dispatchEvent(new Event('change'));
        out.addEff = JSON.stringify(A().heal.effects);
        ab.undo();
        // 加欄位叫出來的空列：刪除鈕收回去、不改資料
        const add2 = [...document.querySelectorAll('#pv select')].find(s => [...s.options].some(o => o.value === 'effects'));
        const fk = [...add2.options].map(o => o.value).find(v => v && !['effects', 'hits'].includes(v));
        add2.value = fk; add2.dispatchEvent(new Event('change'));
        const drop = document.querySelector(`#pv button[data-drop="${fk}"]`), before = JSON.stringify(A().heal);
        drop?.click();
        out.drop = [!!drop, !!document.querySelector(`#pv [data-k="${fk}"]`), JSON.stringify(A().heal) === before];

        // ---------- 特效框 ----------
        const q = (k) => document.querySelector(`#pv [data-k="${k}"]`);
        ab.select('fireball');
        out.fxRows = [...document.querySelectorAll('#pv .fxbox .fields > .k:not(.unset)')].map(e => e.textContent);
        out.fxIcon = [q('fx.cast.img')?.value, q('fx.travel.img')?.value];
        // 不顯示＝拿掉 img；清空所有欄位 cast 留 {}
        const cast0 = JSON.stringify(A().fireball.cast);
        fire(q('fx.cast.particle'), 'fire-burst');
        fire(q('fx.cast.img'), 'none');
        out.castDef = JSON.stringify(A().fireball.cast);
        fire(q('fx.cast.particle'), '');
        out.castEmpty = JSON.stringify(A().fireball.cast);
        fire(q('fx.cast.img'), 'own');
        out.castOwn = [A().fireball.cast.img, !!q('fx.cast.img.own')];
        ab.undo(); ab.undo(); ab.undo(); ab.undo();
        out.castUndo = JSON.stringify(A().fireball.cast) === cast0;
        // particle 不存在標紅、沒有 ↗；存在的有 ↗
        out.ptGo = !!q('fx.fx.particle')?.parentElement.querySelector('a.go');
        fire(q('fx.fx.particle'), 'nope-p');
        out.ptBad = [q('fx.fx.particle').classList.contains('bad'), !!q('fx.fx.particle').parentElement.querySelector('a.go')];
        ab.undo();
        // 粒子清單最上面（無）＝拿掉 particle
        const ptIn = q('fx.fx.particle');
        ptIn.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
        const opt0 = document.querySelector('.combo:not([hidden]) .opt');
        out.ptNone = [opt0?.textContent, (opt0?.click(), JSON.stringify(A().fireball.fx))];
        ab.undo();
        // travel 換 type：只列這型的欄位、舊的留著（標存檔清掉），存檔時才清
        fire(q('fx.travel.type'), 'ranged');
        out.trRanged = [[...document.querySelectorAll('#pv [data-k^="fx.travel."]')].map(e => e.dataset.k).filter(k => k !== 'fx.travel.type').join(),
                        A().fireball.travel.size, q('fx.travel.type').parentElement.textContent.includes('存檔清掉')];
        fire(q('fx.travel.type'), 'spell');
        out.trBack = A().fireball.travel.size;
        fire(q('fx.travel.type'), 'ranged');
        await save();
        out.trSaved = JSON.stringify(JSON.parse(await disk('ability.json')).fireball.travel);
        for (let i = 0; i < 4; i++) ab.undo();   // 存檔清欄位也是一步
        out.trUndo = JSON.stringify(A().fireball.travel) === JSON.stringify(JSON.parse(orig['ability.json']).fireball.travel);
        await save();
        // 選「無」＝拿掉 travel
        fire(q('fx.travel.type'), '');
        out.trNone = 'travel' in A().fireball;
        ab.undo();
        // fall：多 angle／dist／scale；依序勾＝parallel:false；scale 填一邊補 1
        ab.select('meteorshower');
        out.fall = ['fx.travel.angle', 'fx.travel.dist', 'fx.travel.scale.0'].every(k => !!q(k));
        q('fx.travel.parallel').click();
        out.seq = A().meteorshower.travel.parallel;
        ab.undo();
        ab.commit(() => {delete A().meteorshower.travel.scale;});
        fire(q('fx.travel.scale.1'), '4');
        out.scale = JSON.stringify(A().meteorshower.travel.scale);
        ab.undo(); ab.undo();
        // 不認識的 type 警告
        ab.commit(() => {A().meteorshower.travel.type = 'zz';});
        out.trBadType = ab.validate('meteorshower').some(w => w.includes('travel.type 不認識：zz'));
        ab.undo();
        // 痕跡：四個欄位都列出來、壞值警告
        const mk = A().meteorshower.mark;
        out.mark = ['fx.mark.img', 'fx.mark.glow', 'fx.mark.dur', 'fx.mark.scale'].every(k => !!q(k)) && [mk.img, mk.glow, mk.dur, mk.scale].join();
        ab.commit(() => {Object.assign(A().meteorshower.mark, {glow: 'no-such-img', dur: 1.5});});
        out.markBad = ['mark.glow', 'mark.dur'].every(k => ab.validate('meteorshower').some(w => w.startsWith(k)));
        ab.undo();
        // 加階段：cast／fx 加 {}、travel 加 spell、anim 叫出空列
        ab.select('heal');
        const addFx = () => q('fx.#add');
        out.addOpts = [...addFx().options].map(o => o.value).filter(Boolean).join();
        fire(addFx(), 'cast');
        out.addCast = JSON.stringify(A().heal.cast);
        fire(addFx(), 'travel');
        out.addTravel = JSON.stringify(A().heal.travel);
        fire(addFx(), 'anim');
        out.addAnim = [!!q('anim'), 'anim' in A().heal];
        document.querySelector('#pv .fxbox button[data-drop="anim"]')?.click();
        out.dropAnim = !!q('anim');
        document.querySelector('#pv .fxbox button[data-del="cast"]').click();
        out.delCast = 'cast' in A().heal;
        ab.undo(); ab.undo(); ab.undo();
        out.fxFinal = ab.validateAll().length;

        // 說明預覽：{#fmt} 顯示公式、{#elm} 顯示元素名、{#formula} 自成一行
        ab.select('fireball');
        out.preview = document.querySelector('#pv .despv')?.textContent;
        out.chips = document.querySelectorAll('#pv .despv .chip').length;
        // token 錯誤：超出 hits、沒有的欄位、沒有 w/h、一般欄位帶索引
        fire(document.querySelector('#pv [data-k="des"]'), '{#fmt1}{#foo}{#wh}{#range2}{#range}');
        out.tokWarns = ab.validate('fireball').filter(w => w.startsWith('說明的'));
        out.tokBad = document.querySelectorAll('#pv .despv .tokbad').length;
        ab.undo();
        out.final2 = ab.validateAll().length;

        // ---------- 技能改名／複製／新增／移出放回／刪除 ----------
        const T = () => S.doc['ab_tree.json'].data, R = () => S.doc['role.json'].data;
        const rid = Object.keys(R()).find(k => R()[k].abilities?.includes('fireball'));
        const idx0 = Object.keys(A()).indexOf('fireball');
        seen = await flow(() => ab.rename('fireball', 'fire_ball'), 'ok');
        out.renDlg = [seen[0]?.includes('ability.json：fireballvolley.refs'), seen[0]?.includes('ab_tree.json：Fire'), seen[0]?.includes(`role.json：${rid}.abilities`),
                      seen[0]?.includes('maps/x.json'), seen[0]?.includes('src/x.js'), seen[0]?.includes('src/old'), seen[0]?.includes('fireball_2'), seen[0]?.includes('json/role.json')];
        out.ren = [Object.keys(A()).indexOf('fire_ball') === idx0, 'fireball' in A(), JSON.stringify(A().fireballvolley.refs), !!T().Fire.find(n => n.id === 'fire_ball'),
                   R()[rid].abilities.includes('fire_ball'), S.sel];
        out.renBad = await flow(() => ab.rename('fire_ball', 'heal'), 'ok');
        ab.undo();
        out.renUndo = ['fireball' in A(), R()[rid].abilities.includes('fireball')];

        ab.dup('firewall');
        out.dup = [Object.keys(A())[Object.keys(A()).indexOf('firewall') + 1], JSON.stringify(T().Fire.find(n => n.id === 'firewall_copy')), S.sel];
        ab.undo();

        // 空格右鍵 → 新增技能（排在這棵樹最後一個技能後面）
        ab.selectTree('Fire');
        const tree = document.querySelector('#view .tree'), tb = tree.getBoundingClientRect();
        const ctx = (el, x, y) => el.dispatchEvent(new MouseEvent('contextmenu', {clientX: x, clientY: y, bubbles: true, cancelable: true}));
        ctx(tree, tb.left + ab.M + 3 * CELL + 5, tb.top + ab.M + 2 * CELL + 5);
        out.cellMenu = [...document.querySelectorAll('.ctxmenu button')].map(b => b.textContent);
        seen = await flow(() => document.querySelector('.ctxmenu button').click(), (d) => {
            const [id, lab] = d.querySelectorAll('input'); id.value = 'flame'; lab.value = '火焰'; return 'ok';
        });
        out.menuGone = !document.querySelector('.ctxmenu');
        out.added = [JSON.stringify(A().flame), Object.keys(A()).indexOf('flame') === Object.keys(A()).indexOf('meteorshower') + 1,
                     JSON.stringify(T().Fire.at(-1)), S.sel];
        // 移出樹 → 不在樹上 → 空格右鍵放回去
        ab.unplace('flame');
        out.unplaced = [!T().Fire.some(n => n.id === 'flame'), 'flame' in A()];
        ctx(tree.isConnected ? tree : document.querySelector('#view .tree'), tb.left + ab.M + 4 * CELL + 5, tb.top + ab.M + 5);
        const put = [...document.querySelectorAll('.ctxmenu button')].find(b => b.textContent.startsWith('放上 flame'));
        out.placeItem = put?.textContent;
        put?.click();
        out.placed = JSON.stringify(T().Fire.find(n => n.id === 'flame'));
        // 節點右鍵選單
        ctx(document.querySelector('#view .node[data-id="flame"]'), 0, 0);
        out.nodeMenu = [...document.querySelectorAll('.ctxmenu button')].map(b => b.textContent).join();
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        out.escMenu = !document.querySelector('.ctxmenu');
        ab.undo(); ab.undo(); ab.undo();
        out.addUndo = 'flame' in A();

        // 刪除：別人的前置、樹節點、角色 abilities 一起拿掉
        seen = await flow(() => ab.remove('fireball'), 'ok');
        out.del = ['fireball' in A(), 'refs' in A().fireballvolley, T().Fire.some(n => n.id === 'fireball'), R()[rid].abilities.includes('fireball'), seen[0]?.includes('src/x.js')];
        ab.undo();

        // ---------- 樹 ----------
        ab.addTree('Holy', '神聖');
        out.addTree = [Object.keys(T()).at(-1), JSON.stringify(T().Holy), S.doc['local.json'].data.Holy?.lab, S.tree];
        out.addTreeBad = (ab.addTree('Fire'), Object.keys(T()).length);
        seen = await flow(() => ab.renameTree('Holy', 'Light'), 'ok');
        out.renTree = [Object.keys(T()).at(-1), S.doc['local.json'].data.Light?.lab, 'Holy' in S.doc['local.json'].data, S.tree];
        ab.moveTree('Light', -1);
        out.moveTree = Object.keys(T()).slice(-2).join();
        ab.moveTree('General', -1);
        out.moveTop = Object.keys(T())[0];
        seen = await flow(() => ab.removeTree('Fire'), 'ok');
        out.delTree = ['Fire' in T(), 'Fire' in S.doc['local.json'].data, 'fireball' in A(), ab.validate('fireball').includes('不在任何一棵樹上'), seen[0]?.includes('5 個技能')];
        // 樹列右鍵選單
        ctx(document.querySelector('#list .item[data-tree="General"]'), 10, 10);
        out.treeMenu = [...document.querySelectorAll('.ctxmenu button')].map(b => `${b.textContent}${b.disabled ? '(x)' : ''}`).join();
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        for (let i = 0; i < 4; i++) ab.undo();
        out.treeUndo = [Object.keys(T()).join(), 'Holy' in S.doc['local.json'].data];

        // ---------- 拖曳換分類 ----------
        await sleep(350);
        const rdrag = (el, to, extra = {}) => {
            const [x, y] = mid(el), [tx, ty] = Array.isArray(to) ? to : mid(to);
            const ev = (type, px, py) => el.dispatchEvent(new PointerEvent(type, {clientX: px, clientY: py, button: 0, buttons: 1, pointerId: 2, bubbles: true}));
            ev('pointerdown', x, y);
            ev('pointermove', tx, ty);
            extra.during?.();
            ev('pointerup', tx, ty);
        };
        const row = (t) => document.querySelector(`#list .item[data-tree="${t}"]`);
        ab.selectTree('Fire');
        // 畫布節點拖到 Ice 列：放在 Ice 最下面一列的下一列、x=0，畫布還是 Fire
        let during = {};
        rdrag(node('fireball'), row('Ice'), {during: () => {
            during = {ghost: !!document.querySelector('.ghost'), hot: document.querySelector('#list .item.drop')?.dataset.tree};
        }});
        out.rdIce = [JSON.stringify(T().Ice.find(n => n.id === 'fireball')), T().Fire.some(n => n.id === 'fireball'), S.tree, S.sel,
                     !!document.querySelector('.ghost'), !!document.querySelector('#list .item.drop')];
        out.rdDuring = [during.ghost, during.hot];
        out.rdCross = ab.validate('fireballvolley').some(w => w.includes('在別棵樹（Ice）'));
        // 拖完緊接著的 click 被吃掉，不會選到別的、畫布不跳
        node('firewall').click();
        out.rdEat = [S.sel, S.tree];
        await sleep(350);
        // 拖到同一棵樹的列：不動
        const hs = S.hi;
        rdrag(node('firewall'), row('Fire'));
        out.rdSame = S.hi === hs;
        // 拖到未分類 → 移出樹，列在未分類底下
        rdrag(node('firewall'), row(ab.UNCAT));
        out.rdUncat = [!!ab.S.doc['ab_tree.json'].data.Fire.find(n => n.id === 'firewall'), !!document.querySelector('#list .item[data-id="firewall"]')];
        // 拖到未分類底下（未分類的技能列、更下面的空白）也算未分類
        const lb = $('list').getBoundingClientRect();
        let hotBelow;
        rdrag(node('fireballvolley'), [lb.left + 40, lb.bottom - 5], {during: () => {hotBelow = document.querySelector('#list .item.drop')?.dataset.tree;}});
        out.rdBelow = [T().Fire.some(n => n.id === 'fireballvolley'), hotBelow];
        rdrag(node('combustion'), document.querySelector('#list .item[data-id="firewall"]'));
        out.rdOnOrphan = T().Fire.some(n => n.id === 'combustion');
        ab.undo(); ab.undo();
        // 左欄未分類的技能拖到畫布空格 → 放在那一格
        const tr = document.querySelector('#view .tree').getBoundingClientRect();
        let cell = {};
        rdrag(document.querySelector('#list .item[data-id="firewall"]'), [tr.left + ab.M + 3 * CELL + 10, tr.top + ab.M + 3 * CELL + 10], {during: () => {
            cell = {mark: !!document.querySelector('#view .dropcell'), bad: !!document.querySelector('#view .dropcell.bad')};
        }});
        out.rdCell = [JSON.stringify(T().Fire.find(n => n.id === 'firewall')), cell.mark, cell.bad, !!document.querySelector('#view .dropcell')];
        // 拖到有人的格子：紅框、不動
        const fv = mid(node('fireballvolley'));
        rdrag(node('firewall'), fv, {during: () => {cell = {bad: !!document.querySelector('#view .dropcell.bad')};}});
        out.rdBusy = [cell.bad, JSON.stringify(T().Fire.find(n => n.id === 'firewall')), $('status').textContent.includes('已經有')];
        // 沒拖動：不改
        await sleep(350);
        const hs2 = S.hi;
        rdrag(node('firewall'), node('firewall'));
        out.rdTiny = S.hi === hs2;
        for (let i = 0; i < 3; i++) ab.undo();
        out.rdUndo = [!!T().Fire.find(n => n.id === 'fireball'), JSON.stringify(T().Fire.find(n => n.id === 'firewall'))];

        // 搜尋結果也能拖到樹列，搜尋時樹列照樣顯示
        $('search').value = 'icebolt'; $('search').dispatchEvent(new Event('input'));
        out.searchTrees = document.querySelectorAll('#list .item[data-tree]').length;
        rdrag(document.querySelector('#list .item[data-id="icebolt"]'), row('Poison'));
        out.rdSearch = JSON.stringify(T().Poison.find(n => n.id === 'icebolt'));
        ab.undo();
        $('search').value = ''; $('search').dispatchEvent(new Event('input'));

        // 未分類列：點了畫布顯示提示
        await sleep(350);
        row(ab.UNCAT).click();
        out.uncatView = [S.tree, document.querySelector('#view .hint')?.textContent.includes('拖到左欄的樹上')];

        // ＋ 新技能：放在目前這棵樹最下面一列的下一列；選未分類時只加技能
        ab.selectTree('Fire');
        await flow(() => $('btnNewAb').click(), (d) => {d.querySelector('input').value = 'nova'; return 'ok';});
        out.btnNew = [JSON.stringify(T().Fire.find(n => n.id === 'nova')), Object.keys(A()).indexOf('nova') === Object.keys(A()).indexOf('meteorshower') + 1];
        ab.selectTree(ab.UNCAT);
        await flow(() => $('btnNewAb').click(), (d) => {d.querySelector('input').value = 'nova2'; return 'ok';});
        out.btnNewUncat = ['nova2' in A(), Object.keys(T()).some(t => T()[t].some(n => n.id === 'nova2')), S.tree];
        ab.undo(); ab.undo();
        out.hintLine = (ab.selectTree('Fire'), document.querySelector('#view .hint')?.textContent);

        // 存檔：role.json 也寫
        await flow(() => ab.rename('heal', 'heal2'), 'ok');
        const rid2 = Object.keys(R()).find(k => R()[k].abilities?.includes('heal2'));
        await save('save');
        out.saveRole = rid2 && JSON.parse(await disk('role.json'))[rid2].abilities.includes('heal2');
        return out;
    });

    t.eq('動畫下拉帶中文名', await t.page.evaluate(() => document.querySelector('#dl-anim option[value=pour]')?.label), '澆水');
    t.eq('讀入技能數', r.load[0], 38);
    t.eq('讀入樹數', r.load[1], 8);
    t.check('給專案根目錄', r.load[2]);
    t.eq('現有資料沒有警告', r.warns.length, 0);
    if (r.warns.length) console.log('    ' + r.warns.join('\n    '));
    t.eq('預設選第一棵樹', r.firstTree, 'General');
    t.eq('左欄列出 8 棵樹', r.listTrees, 8);
    t.eq('未分類列＝敵人的重招', r.uncatRow, '未分類6');
    t.eq('左欄沒有多餘文字（沒有不在樹上的技能時不印 0）', JSON.stringify(r.listText), '[]');
    t.eq('Fire 樹 5 個節點', r.nodes, 5);
    t.eq('Fire 樹連線 4＋短線 3', r.links, 7);
    t.eq('節點位置照格子', r.nodePos.join(), '8px,8px');
    t.eq('點節點選技能', r.sel.join(), 'fireball,Fire');
    t.eq('表單標題', r.formHead, 'fireball');
    t.eq('沒有前置顯示 —', r.refsRow, '—');
    t.eq('前置唯讀顯示', r.refsRow2, 'fireball');
    t.eq('cast／travel／fx 的 particle 在 particle.json 沒有會警告（有的不警告）', JSON.stringify(r.ptWarn), JSON.stringify([true, 1]));
    t.check('cast/travel/fx 不進其他欄位', r.other?.startsWith('（0）'), r.other);
    t.eq('改 cd', r.cd, 4);
    t.check('改值不動 key 順序', r.keyOrder);
    t.check('樹列出現未存點', r.dirtyMark);
    t.eq('清空刪 key', r.cleared, false);
    t.eq('undo', r.undo, 5);
    t.eq('樹名寫進 local.json（分組 ability）', JSON.stringify(r.treeLab), JSON.stringify({lab: '火焰', grp: 'ability'}));
    t.eq('清空樹名拿掉整個 key', r.treeLabGone, false);
    t.check('沒有樹名有警告', r.treeLabWarn);
    t.eq('樹名 undo', r.treeLabUndo, '火焰');
    t.eq('存檔寫 ability.json', r.saved[0], 4);
    t.eq('存檔寫 local.json', r.saved[1], '火焰');
    t.check('沒改的檔不動', r.saved[2]);
    t.check('存完不是未存狀態', !r.clean);
    t.eq('外部修改問一次', r.merge[0], 1);
    t.eq('合併保留外部修改', r.merge[1], 99);
    t.eq('合併保留這裡的修改', r.merge[2], 5);
    t.check('疊格警告', r.treeWarns.some(w => w.includes('疊在同一格')), r.treeWarns.join('；'));
    t.check('不存在的技能警告', r.treeWarns.some(w => w.includes('nope 不在 ability.json')));
    t.check('兩棵樹警告', r.treeWarns.some(w => w.includes('fireball 也在 Ice')));
    t.eq('heal 沒警告', r.orphanWarn, 0);
    t.eq('不在樹上的技能列在左欄', r.orphan.filter(k => !k.startsWith('e_')).join(), 'heal');
    t.check('不在樹上有警告', r.orphanAbWarn);
    t.check('搜尋名稱', r.search.includes('fireball') && r.search.includes('firewall') && !r.search.includes('heal'), r.search.join());

    t.eq('拖節點吸附格子', r.drag.join(), '0,3,id,x,y,fireballvolley');
    t.check('小於 4px 不算拖', r.tiny);
    t.check('拖到有人的格子不動', r.occupied[0] === 0 && r.occupied[1] === 3 && r.occupied[2].includes('已經有'), r.occupied.join());
    t.eq('拖到負座標夾在 0', r.clamp, 0);
    t.eq('拖節點 undo', r.dragUndo.join(), '2,1');
    t.check('拉線時有虛線', r.temp);
    t.eq('拉線加前置', r.addRef[0], '["combustion","firewall"]');
    t.check('放開後虛線消失', !r.addRef[1]);
    t.eq('新線被選中', r.addRef[2], 'firewall>meteorshower');
    t.check('選中的線標色', r.linkSel);
    t.eq('重複拉不加', r.dupRef, 2);
    t.check('拉到空白不改', r.dropNowhere);
    t.eq('點線選取', r.clickLink, 'firewall>meteorshower');
    t.eq('Del 刪前置', JSON.stringify(r.delRef), JSON.stringify(['["combustion"]', null]));
    t.eq('刪最後一個前置拿掉 refs', r.delLast[0], false);
    t.eq('沒有 refs 就不畫短線', r.delLast[1], 5);
    t.eq('前置 undo', r.refUndo.join(' '), '["combustion"] ["fireball"]');
    t.check('前置不在上面：警告＋紅線', r.badLink[0] && r.badLink[1], JSON.stringify(r.badLink));
    t.eq('移回去沒警告', r.badLinkUndo, 0);
    t.check('繞圈警告', r.cycle);
    t.check('跨樹警告', r.cross);
    t.eq('最後沒有警告', r.final, 0);

    t.eq('卡片摘要', r.cards.join(' | '), '火 10+1.5×int | 命中時・對目標・持續傷害 burn 火 -5・3 回合・最多 3 層');
    t.eq('卡片改欄位', r.hitPow, 2);
    t.eq('新增傷害卡', r.addHit.slice(0, 2).join(' '), '2 {"elm":"phy","pow":1}');
    t.eq('新增後卡片數', r.addHit[2], 3);
    t.check('卡片不認識的 key 進額外欄位', r.hitRaw);
    t.eq('刪光卡片拿掉 key', r.delHits, false);
    t.check('卡片 undo', r.hitsUndo);
    t.eq('加欄位 effects 直接加卡', r.addEff, '[{"type":"mod"}]');
    t.eq('加欄位叫出來的空列有刪除鈕、按了收回去、不改資料', JSON.stringify(r.drop), '[true,false,true]');

    t.eq('特效框照播放順序列階段', r.fxRows.join(), '施法,飛行,命中');
    t.eq('cast 不顯示、travel 自訂', r.fxIcon.join(), 'none,own');
    t.eq('不顯示＝拿掉 img', r.castDef, '{"particle":"fire-burst"}');
    t.eq('清空所有欄位 cast 留 {}', r.castEmpty, '{}');
    t.eq('自訂＝先帶佔位圖、出選圖器', r.castOwn.join(), '❓,true');
    t.check('cast undo 回原樣', r.castUndo);
    t.check('particle 存在有 ↗', r.ptGo);
    t.eq('particle 不存在標紅、沒 ↗', r.ptBad.join(), 'true,false');
    t.eq('粒子清單最上面（無）＝拿掉 particle', JSON.stringify(r.ptNone), JSON.stringify(['（無）', '{"img":""}']));
    t.eq('travel ranged 只列 particle／randomDelay／parallel、舊欄位留著、標存檔清掉', JSON.stringify(r.trRanged), JSON.stringify(['fx.travel.particle,fx.travel.randomDelay,fx.travel.parallel', 64, true]));
    t.eq('切回 spell 數字還在', r.trBack, 64);
    t.eq('存檔清掉這型用不到的', r.trSaved, '{"type":"ranged","particle":"fire-trail"}');
    t.check('travel undo 回原樣', r.trUndo);
    t.eq('type 選無＝拿掉 travel', r.trNone, false);
    t.check('fall 多 angle／dist／scale', r.fall);
    t.eq('依序勾＝parallel:false', r.seq, false);
    t.eq('scale 填一邊另一邊補 1', r.scale, '[1,4]');
    t.check('不認識的 travel.type 警告', r.trBadType);
    t.eq('加階段選項', r.addOpts, 'anim,cast,travel,meteor,nova,fx,mark,zoneFx');
    t.eq('痕跡欄位', r.mark, 'fx-crater,fx-crater-glow,5,0.6');
    t.check('痕跡的壞圖／壞數字警告', r.markBad);
    t.eq('加施法＝{}', r.addCast, '{}');
    t.eq('加飛行＝spell', r.addTravel, '{"type":"spell"}');
    t.eq('加動畫叫出空列、不改資料', r.addAnim.join(), 'true,false');
    t.eq('空列刪除收回去', r.dropAnim, false);
    t.eq('× 拿掉階段', r.delCast, false);
    t.eq('特效框改完沒警告', r.fxFinal, 0);

    // 數字欄 ↑↓：同一格連按併成一步 undo（能力分頁自己的 commit）
    const nk = await t.page.evaluate(() => {
        window.__ab.select('fireball');
        return [...document.querySelectorAll('#pv input[type=number]')].find(i => i.value !== '')?.dataset.k;
    });
    const nv = () => t.page.evaluate((k) => document.querySelector(`#pv input[data-k="${k}"]`).value, nk);
    const n0 = await nv();
    await t.page.focus(`#pv input[data-k="${nk}"]`);
    await t.page.keyboard.press('ArrowUp'); await t.page.keyboard.press('ArrowUp');
    const n2 = await nv();
    await t.page.evaluate(() => window.__ab.undo());
    t.check('↑↓：數字欄跳值、連按一步 undo', !!nk && n2 !== n0 && (await nv()) === n0, JSON.stringify([nk, n0, n2]));
    t.check('預覽 fmt 顯示公式', r.preview?.includes('10+1.5×'), r.preview);
    t.check('預覽 formula 換行', r.preview?.includes('\n'), r.preview);
    t.eq('預覽色塊數', r.chips, 2);
    t.eq('token 錯誤 4 個', r.tokWarns.length, 4);
    if (r.tokWarns.length !== 4) console.log('    ' + r.tokWarns.join('\n    '));
    t.eq('預覽標紅 4 個', r.tokBad, 4);
    t.eq('改回來沒警告', r.final2, 0);

    t.eq('改名對話框列出一起改的（refs／樹／角色）', r.renDlg.slice(0, 3).join(), 'true,true,true');
    t.eq('改名對話框列出外部引用（maps、src）', r.renDlg.slice(3, 5).join(), 'true,true');
    t.eq('不列 src/old、fireball_2、role.json', r.renDlg.slice(5).join(), 'false,false,false');
    t.eq('改名保留位置、舊 id 消失', r.ren.slice(0, 2).join(), 'true,false');
    t.eq('改名連動 refs', r.ren[2], '["fire_ball"]');
    t.check('改名連動樹節點', r.ren[3]);
    t.check('改名連動 role.json abilities', r.ren[4]);
    t.eq('改名後選新 id', r.ren[5], 'fire_ball');
    t.eq('改成已有的 id 不跳對話框', r.renBad.length, 0);
    t.eq('改名 undo', r.renUndo.join(), 'true,true');
    t.eq('複製排在後面、樹上放右邊空格', r.dup.join(' '), 'firewall_copy {"id":"firewall_copy","x":3,"y":0} firewall_copy');
    t.check('空格右鍵有新增', r.cellMenu[0]?.startsWith('新增技能…（3,2）'), r.cellMenu.join());
    t.check('選完選單關掉', r.menuGone);
    t.eq('新增技能內容', r.added[0], '{"icon":"❓","mode":"active","lab":"火焰","des":""}');
    t.check('新增排在這棵樹最後一個後面', r.added[1]);
    t.eq('新增放在右鍵的格子', r.added[2], '{"id":"flame","x":3,"y":2}');
    t.eq('新增後選取', r.added[3], 'flame');
    t.eq('移出樹保留技能', r.unplaced.join(), 'true,true');
    t.check('空格選單有放上不在樹上的', r.placeItem?.startsWith('放上 flame'), r.placeItem);
    t.eq('放回樹上', r.placed, '{"id":"flame","x":4,"y":0}');
    t.eq('節點右鍵選單', r.nodeMenu, '改名…,複製,移出這棵樹,刪除…');
    t.check('Esc 關選單', r.escMenu);
    t.eq('新增 undo', r.addUndo, false);
    t.eq('刪除連帶清 refs／樹／角色', r.del.slice(0, 4).join(), 'false,false,false,false');
    t.check('刪除對話框列外部引用', r.del[4]);
    t.eq('新增樹', r.addTree.join(' '), 'Holy [] 神聖 Holy');
    t.eq('樹 id 重複不加', r.addTreeBad, 9);
    t.eq('樹改名連 local.json', r.renTree.join(), 'Light,神聖,false,Light');
    t.eq('樹上移', r.moveTree, 'Light,Enhancement');
    t.eq('第一棵不能再上移', r.moveTop, 'General');
    t.eq('刪除樹：技能留著變不在樹上', r.delTree.join(), 'false,false,true,true,true');
    t.eq('樹列右鍵選單', r.treeMenu, '改名…,上移(x),下移,新增樹…,刪除…');
    t.check('樹 undo', r.treeUndo[0] === 'General,Sword,Archery,Fire,Ice,Poison,Support,Enhancement' && !r.treeUndo[1], r.treeUndo.join(' '));
    t.eq('拖節點到 Ice 列：放 Ice 最下面下一列 x=0', r.rdIce[0], '{"id":"fireball","x":0,"y":5}');
    t.eq('換分類：原本的樹拿掉、畫布不換、選它', r.rdIce.slice(1, 4).join(), 'false,Fire,fireball');
    t.eq('放開後拖曳影子／反白消失', r.rdIce.slice(4).join(), 'false,false');
    t.eq('拖曳中有影子、樹列反白', r.rdDuring.join(), 'true,Ice');
    t.check('前置留著、跨樹標警告', r.rdCross);
    t.eq('拖完的 click 被吃掉', r.rdEat.join(), 'fireball,Fire');
    t.check('拖到同一棵樹的列不動', r.rdSame);
    t.eq('拖到未分類移出樹', r.rdUncat.join(), 'false,true');
    t.eq('拖到未分類下方空白也算未分類（未分類列反白）', r.rdBelow.join(), `false,${'#uncat'}`);
    t.eq('拖到未分類底下的技能列也算未分類', r.rdOnOrphan, false);
    t.eq('左欄拖到畫布空格放在那一格', r.rdCell[0], '{"id":"firewall","x":3,"y":3}');
    t.eq('拖到空格時框起來、放開後消失', r.rdCell.slice(1).join(), 'true,false,false');
    t.eq('拖到有人的格子：紅框、不動、提示', r.rdBusy.join(), 'true,{"id":"firewall","x":3,"y":3},true');
    t.check('沒拖動不改', r.rdTiny);
    t.eq('拖曳換分類 undo', r.rdUndo.join(), 'true,{"id":"firewall","x":2,"y":0}');
    t.eq('搜尋時樹列照樣顯示（8 棵＋未分類）', r.searchTrees, 9);
    t.eq('搜尋結果拖到樹列', r.rdSearch, '{"id":"icebolt","x":0,"y":3}');
    t.eq('點未分類：畫布顯示提示', r.uncatView.join(), `${'#uncat'},true`);
    t.eq('＋新技能放最下面一列的下一列', r.btnNew[0], '{"id":"nova","x":0,"y":7}');
    t.check('＋新技能排在這棵樹最後一個後面', r.btnNew[1]);
    t.eq('選未分類時＋新技能不上樹', r.btnNewUncat.join(), 'true,false,#uncat');
    t.eq('畫布操作提示', r.hintLine, '空格按右鍵：新增・拖節點：移位置／拖到左欄的樹換分類・藍點拉線：設前置・點線＋Del：刪前置');
    t.check('存檔寫 role.json', r.saveRole);
});
