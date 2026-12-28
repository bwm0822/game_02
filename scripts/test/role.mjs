// 角色編輯器（tools/role）：用 window.__re 直接呼叫，OPFS 當假的專案根目錄（public/assets、src）
import {run} from './harness.mjs'

run('role', async t => {
    await t.page.goto(new URL('tools/role/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__re && Object.keys(window.__re.S.ext.items).length);

    const r = await t.page.evaluate(async () => {
        const re = window.__re, S = re.S, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const answer = async (v) => {
            for (let i = 0; i < 200 && !$('dlgAsk').open; i++) await sleep(20);
            if (!$('dlgAsk').open) return null;
            const text = $('dlgAsk').textContent;
            $('dlgAsk').close(v);
            return text;
        };
        const save = async (...answers) => {
            let done = false;
            const p = re.save().finally(() => {done = true;}), seen = [];
            while (!done)
            {
                if ($('dlgAsk').open) {seen.push($('dlgAsk').textContent); $('dlgAsk').close(answers.shift() ?? 'cancel');}
                await sleep(20);
            }
            await p;
            return seen;
        };

        const orig = await (await fetch('/assets/json/role.json')).text();
        const opfs = await navigator.storage.getDirectory();
        for await (const name of opfs.keys()) await opfs.removeEntry(name, {recursive: true});
        const dir = async (parent, ...names) => {let d = parent; for (const n of names) d = await d.getDirectoryHandle(n, {create: true}); return d;};
        const write = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const proj = await dir(opfs, 'game');
        const json = await dir(proj, 'public', 'assets', 'json');
        const disk = async () => (await (await json.getFileHandle('role.json')).getFile()).text();
        await write(json, 'role.json', orig);
        await write(await dir(proj, 'public', 'assets', 'm'), 'test.json', JSON.stringify({objs: [{name: 'karen'}, {name: 'karen_2'}]}));
        await write(await dir(proj, 'src'), 'x.js', 'const a = 1;\nconst who = "karen";\n');
        await write(await dir(proj, 'src', 'old'), 'y.js', 'karen');

        await re.setAssets(proj);
        await re.IC.ready;
        out.warns = re.validateAll();
        out.load = [Object.keys(S.data).length === Object.keys(JSON.parse(orig)).length, !!S.assets.root, S.assets.dir.name];
        await save('save');
        out.roundtrip = (await disk()) === orig;

        // 物品欄：字串留字串、數量不是 1 才變物件；物件留物件
        const items = () => S.data.trump.inv.storage.items;
        const sel = (id) => {S.sel = id; S.view = 'form'; re.render();};
        sel('trump');
        const secs = () => [...document.querySelectorAll('#view .sec.fold')];
        const btn = (text) => [...document.querySelectorAll('#view .head button')].find(b => b.textContent === text);
        out.foldDefault = [secs().length, secs().every(s => s.textContent.startsWith('▶')), document.querySelectorAll('#view .cell').length,
                           secs().find(s => s.textContent.includes('物品'))?.textContent];
        secs().find(s => s.textContent.includes('物品')).click();
        out.foldClick = document.querySelectorAll('#view .cell').length > 0;
        sel('karen');
        out.foldKeep = secs().find(s => s.textContent.includes('物品')).textContent.startsWith('▼');
        btn('全部收合').click();
        const addSel = document.querySelector('#view .fields > select');
        addSel.value = 'corpse'; addSel.dispatchEvent(new Event('change'));
        out.foldAdd = [secs().find(s => s.textContent.includes('外觀')).textContent.startsWith('▼'), secs().find(s => s.textContent.includes('物品')).textContent.startsWith('▶')];
        re.undo();
        const add2 = [...document.querySelectorAll('#view .form > .fields > select')].at(-1);
        const fk = [...add2.options].map(o => o.value).find(v => v && !['attrs', 'ratio', 'grid', 'zone', 'corpse', 'inv', 'schedule'].includes(v));
        add2.value = fk; add2.dispatchEvent(new Event('change'));
        const drop = document.querySelector(`#view button[data-drop="${fk}"]`), before = JSON.stringify(S.data);
        drop?.click();
        out.drop = [!!drop, !!document.querySelector(`#view [data-k="${fk}"]`), JSON.stringify(S.data) === before];        sel('trump');
        btn('全部展開').click();
        out.foldAll = secs().every(s => s.textContent.startsWith('▼'));
        const cellInputs = () => [...document.querySelectorAll('#view .cell input')];
        const fire = (el, v) => {el.value = v; el.dispatchEvent(new Event('change'));};
        fire(cellInputs()[0], 'sword-2');
        out.invRename = JSON.stringify(items()[0]);
        fire(document.querySelector('#view .cell input.cnt'), '3');
        out.invCount = JSON.stringify(items()[0]);
        fire(cellInputs()[2], 'gloves_01');
        out.invObj = JSON.stringify(items()[1]);
        document.querySelector('#view .cells button.add').click();
        document.querySelector('dialog.itempick .tile[data-id="apple"]').click();
        out.invAdd = items().at(-1);
        const n0 = items().length;
        document.querySelector('#view .cell button').click();
        out.invDel = [items().length === n0 - 1, JSON.stringify(items()[0])];
        for (let i = 0; i < 5; i++) re.undo();
        out.invUndo = JSON.stringify(items()) === JSON.stringify(JSON.parse(orig).trump.inv.storage.items);
        re.set('trump', ['inv', 'storage', 'items', 0], 'nope');
        out.invBad = [re.validate('trump').some(w => w.includes('nope')), !!document.querySelector('#view .cell.bad')];
        out.secBad = secs().filter(s => s.classList.contains('bad')).map(s => s.textContent.replace(/[▼▶]|（.*/g, ''));
        re.undo();

        // 整筆 JSON 模式
        btn('JSON').click();
        const full = () => document.querySelector('#view textarea[data-k="#full"]');
        const fireJ = (v) => {full().value = v; full().dispatchEvent(new Event('input')); full().dispatchEvent(new Event('change'));};
        out.jsonShow = [!!full(), JSON.parse(full().value).lab === S.data.trump.lab, !document.querySelector('#view .fields'), !!document.querySelector('.pv canvas')];
        const j = JSON.parse(full().value); j.gold = 777; j.zzz = 1;
        fireJ(JSON.stringify(j));
        out.jsonApply = [S.data.trump.gold, S.data.trump.zzz, Object.keys(S.data).indexOf('trump') === Object.keys(JSON.parse(orig)).indexOf('trump')];
        re.undo();
        out.jsonUndo = [S.data.trump.gold === JSON.parse(orig).trump.gold, 'zzz' in S.data.trump];
        fireJ('{"lab": ');
        out.jsonBad = [S.data.trump.lab === JSON.parse(orig).trump.lab, !!S.drafts['#full'], full().value];
        btn('表單').click();
        out.jsonDraftWarn = document.querySelector('#view .warns')?.textContent.includes('整筆 JSON 有錯');
        btn('JSON').click();
        fireJ('[1]');
        out.jsonNotObj = [Array.isArray(S.data.trump), !!S.drafts['#full']];
        sel('karen');
        out.jsonKeep = [!!full(), !S.drafts['#full'], JSON.parse(full().value).lab === S.data.karen.lab];
        btn('表單').click();
        sel('trump');

        // 作息
        const sch = () => S.data.karen.schedule;
        sel('karen');
        re.set('karen', ['style'], 'weak');    // 留著，後面存檔才有警告可問
        out.style = re.validate('karen').some(w => w.includes('weak'));
        out.schCards = [document.querySelectorAll('#view .card[data-sch]').length, !!document.querySelector('#view .schhint'), sch().length];
        const ns0 = sch().length, last = sch().at(-1);
        re.addSch('karen');
        const k = S.schSel.i;
        out.schAdd = [sch().length - ns0, k, sch()[k].map === last.map, re.validate('karen').filter(w => w.startsWith('作息')).length, JSON.stringify(sch()[k])];
        re.set('karen', ['schedule', k, 'go'], 'nowhere');
        re.set('karen', ['schedule', k, 't'], '8:00');
        out.schBad = re.validate('karen').filter(w => w.startsWith(`作息 ${k + 1} `)).length;
        re.set('karen', ['schedule', k, 'do'], 'patrol');
        out.patrol = [re.validate('karen').some(w => w.includes('巡邏沒有 route')), !!document.querySelector('#view .card[data-sch] input[data-tags]')];
        re.undo(); re.undo(); re.undo(); re.undo();
        out.schUndo = sch().length === ns0;
        S.schSel = {id: 'karen', i: 0}; re.render();
        out.schMode = [!document.querySelector('#view .card [data-k="schedule.0.t#mode"]'), !document.querySelector('#view .card [data-k="schedule.0.map"]'),
            !!document.querySelector('#view .card [data-k="schedule.0.dest"]'), !!document.querySelector('#view .card [data-k="schedule.0.dep.h"]')];
        out.navMaps = !!document.getElementById('dl-nav-m/m_04x05')?.options.length;

        // 預覽
        await sleep(300);
        out.preview = +document.querySelector('.pv canvas').dataset.drawn;
        sel('guard-1');
        await sleep(300);
        out.previewEquip = +document.querySelector('.pv canvas').dataset.drawn;
        // 藏頭／頭髮（關掉裝備，免得頭盔先藏了頭髮）：各少畫、記住、不改資料；勾回來恢復
        {
            const drawn = () => +document.querySelector('.pv canvas').dataset.drawn;
            const box = (k) => document.querySelector(`.pv input[data-hide=${k}]`);
            const tick = async (el, v) => {el.checked = v; el.dispatchEvent(new Event('change')); await sleep(300);};
            const eqBox = [...document.querySelectorAll('.pv .opts label')].find(l => l.textContent === '裝備').querySelector('input');
            sel('wick'); await sleep(300);
            const data0 = JSON.stringify(S.data.wick);
            const nEq = drawn();
            await tick(eqBox, false);
            const n0 = drawn();
            await tick(box('head'), false);
            const n1 = drawn();
            await tick(box('hair'), false);
            out.hide = [n0 - n1, n1 - drawn() >= 1, localStorage.getItem('tools.preview.hide'), JSON.stringify(S.data.wick) === data0, re.dirty?.('wick') ?? false];
            await tick(box('head'), true); await tick(box('hair'), true); await tick(eqBox, true);
            out.hide.push(drawn() === nEq, localStorage.getItem('tools.preview.hide'));
            sel('guard-1'); await sleep(300);
        }
        {
            const {partsOf} = await import('/tools/role/preview.js');
            const items = {h: {cat: 'CAT_HELMET', equip: {sprite: 'h', scale: 0.25, x: 1, y: 2, hideHair: true, f: {scale: 0.2, x: 3, y: 4}}}};
            const eq = (sex) => partsOf({sex, inv: {equips: ['h']}}, items).find(p => p.sprite === 'h').p;
            const f = eq('f'), m = eq(undefined);
            out.previewSex = [f.scale, f.x, f.y, f.hideHair, m.scale, m.x, m.y].join(',');
        }

        // 改名：掃 assets、src（不含 src/old）
        let p = re.rename('karen', 'karen2');
        const dlg = await answer('cancel'); await p;
        out.dlgText = dlg;
        out.renameDlg = [dlg.includes('m/test.json'), dlg.includes('src/x.js：2 行'), dlg.includes('src/old'), (dlg.match(/karen_2/g) ?? []).length];
        p = re.rename('karen', 'karen2');
        await answer('ok'); await p;
        const ks = Object.keys(S.data);
        out.rename = [ks.indexOf('karen2') === Object.keys(JSON.parse(orig)).indexOf('karen'), 'karen' in S.data, S.sel];
        re.undo();

        p = re.remove('dummy');
        await answer('ok'); await p;
        out.remove = 'dummy' in S.data;
        re.undo();

        const lastNpc = Object.keys(S.data).filter(k => S.data[k].kind === 'npc').at(-1);
        re.add('npc_new', 'npc');
        const k2 = Object.keys(S.data);
        out.add = [k2.indexOf('npc_new') === k2.indexOf(lastNpc) + 1, S.data.npc_new.kind, S.sel, Array.isArray(S.data.npc_new.schedule), re.validate('npc_new').length];
        re.add('wolf2', 'animal');
        out.addAnimal = [S.data.wolf2.animal, S.data.wolf2.grid?.w];
        re.add('bad id', 'npc');
        out.badId = 'bad id' in S.data;

        // 清單分組、總覽表
        out.groups = [...document.querySelectorAll('#list .group')].map(g => g.textContent.replace(/^[▾▸]/, ''));
        S.view = 'table'; S.tab = 2; re.render();
        out.table = [document.querySelectorAll('#view tbody tr').length, Object.values(S.data).filter(x => x.kind === 'npc').length];
        S.grp = 'nowhere'; re.render();
        out.tableLoc = [document.querySelectorAll('#view tbody tr').length, !!document.querySelector('#view .tabs select[data-k="grpFilter"]')];
        S.grp = 'brooklyn'; re.render();
        out.tableGrp = [document.querySelectorAll('#view tbody tr').length, Object.values(S.data).filter(x => x.kind === 'npc' && x.grp === 'brooklyn').length,
                        [...document.querySelectorAll('#view thead th')].some(th => th.textContent.startsWith('子分類'))];
        S.tab = 0; re.render();
        out.tableAll = [S.grp, !!document.querySelector('#view .tabs select[data-k="grpFilter"]')];
        S.tab = re.SC.TABS.findIndex(t => t.kind === 'animal'); re.render();
        out.tableAnimal = [...document.querySelectorAll('#view thead th')].map(th => th.textContent).join('|');
        // 第三欄預覽：總覽表時右欄空、中間把手藏起來；選了角色才有預覽跟把手
        const tick = () => new Promise(res => setTimeout(res));
        const grip = () => document.querySelector('.mid-grip');
        await tick();
        out.right = [document.getElementById('right').childElementCount, grip().style.display];
        S.view = 'form'; S.sel = 'wick'; re.render();
        await tick();
        out.right.push(!!document.querySelector('#right .pv canvas'), grip().style.display, !document.querySelector('#view .pv'));
        [...document.querySelectorAll('#list .group')].find(g => g.textContent.startsWith('▸'))?.dispatchEvent(new MouseEvent('click', {altKey: true, bubbles: true}));
        out.dom = [document.body.innerText.includes('[object'), [...document.querySelector('#view .form').childNodes].some(n => n.nodeType === Node.TEXT_NODE),
                   document.querySelectorAll('#list .item').length === Object.keys(S.data).length];

        // 子分類 grp：新增空的、拖進去、改名、合併、刪除、改 kind 清掉、新角色跟著目前的子分類
        const heads = () => [...document.querySelectorAll('#list .group')].map(g => g.textContent.replace(/^[▾▸]/, ''));
        const head = (kind, g) => document.querySelector(`#list .group[data-kind="${kind}"]${g === undefined ? ':not([data-grp])' : `[data-grp="${g}"]`}`);
        const flushed = (id) => JSON.stringify(Object.keys(S.data[id]).slice(0, 3));
        S.view = 'table'; S.sel = null; re.render();
        const ctx = (el) => {
            el.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, clientX: 10, clientY: 10}));
            const m = [...document.querySelectorAll('.ctxmenu button')].map(b => b.textContent);
            document.querySelector('.ctxmenu')?.remove();
            return m;
        };
        out.menus = [ctx(head('rogue')), ctx(head('npc', 'brooklyn'))];
        await re.newGrp('rogue', '山賊');
        out.grpNew =[re.grpsOf('rogue').at(-1), heads().includes('山賊（0）'), !!head('rogue', '山賊')];
        await re.newGrp('rogue', '山賊');
        out.grpDup = $('status')?.textContent ?? '';
        const ev = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 1}));
        const center = (el) => {const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];};
        const openAll = () => {
            for (let i = 0; i < 50; i++)
            {
                const g = [...document.querySelectorAll('#list .group')].find(x => x.textContent.startsWith('▸'));
                if (!g) break;
                g.click();
            }
        };
        const drag = (id, kind, g) => {
            openAll();
            const row = document.querySelector(`#list .item[data-id="${id}"]`), to = head(kind, g);
            if (!row || !to) return false;
            to.scrollIntoView();
            const [x0, y0] = center(row);
            ev(row, 'pointerdown', x0, y0);
            const [x1, y1] = center(to);
            ev(row, 'pointermove', x1, y1);
            ev(row, 'pointerup', x1, y1);
            row.click();    // 真的滑鼠放開後瀏覽器會補一次 click，拖曳就是要吃掉它；不送的話吃 click 的監聽會留著，300ms 內的下一個 click 被吃掉
            return true;
        };
        out.drag = [drag('rogue-1', 'rogue', '山賊'), S.data['rogue-1'].grp, flushed('rogue-1'), heads().includes('山賊（1）')];
        re.undo();
        out.dragUndo = [S.data['rogue-1'].grp, heads().includes('山賊（0）')];
        re.redo();
        out.dragOther = [drag('rogue-1', 'npc'), S.data['rogue-1'].kind, S.data['rogue-1'].grp, $('status').textContent.includes('不能拖到別的分類')];
        drag('rogue-1', 'rogue');
        out.dragBack = 'grp' in S.data['rogue-1'];
        re.setGrp('rogue-2', '山賊');
        re.setGrp('bandit-1', '土匪');
        p = re.renameGrp('rogue', '山賊', '土匪');
        out.mergeAsk = await answer('ok'); await p;
        out.merge2 = [S.data['rogue-2'].grp, re.grpsOf('rogue').includes('山賊')];
        re.undo();
        out.mergeUndo = S.data['rogue-2'].grp;
        await re.renameGrp('rogue', '山賊', '強盜');
        out.renamed = [S.data['rogue-2'].grp, re.grpsOf('rogue').includes('山賊')];
        p = re.removeGrp('rogue', '強盜');
        out.delAsk = await answer('ok'); await p;
        out.deleted = ['grp' in S.data['rogue-2'], 'rogue-2' in S.data, re.grpsOf('rogue').includes('強盜')];
        await re.newGrp('monster', '空的');
        await re.removeGrp('monster', '空的');
        out.delEmpty = re.grpsOf('monster').includes('空的');
        re.setKind('bandit-1', 'monster');
        out.kindClear = [S.data['bandit-1'].kind, 'grp' in S.data['bandit-1']];
        re.undo();
        re.setGrp('bandit-2', '土匪');
        S.sel = 'bandit-2'; S.view = 'form'; re.render();
        p = re.askNew();
        for (let i = 0; i < 100 && !$('dlgAsk').open; i++) await sleep(20);
        out.newDefault = $('dlgAsk').querySelector('[data-k="newGrp"]').value;
        $('dlgAsk').querySelector('input').value = 'bandit-9';
        $('dlgAsk').close('ok'); await p;
        const k3 = Object.keys(S.data);
        out.newGrp = [S.data['bandit-9'].grp, k3.indexOf('bandit-9') === k3.indexOf('bandit-2') + 1, flushed('bandit-9')];
        out.formGrp = !!document.querySelector('#view [data-k="grp"]');
        S.view = 'table'; re.render();

        // 存檔：有警告仍可存、外部修改合併
        const seen = await save('save');
        out.saved = [seen.length, JSON.parse(await disk()).npc_new?.kind, $('dirty').hidden];
        const ext = JSON.parse(await disk());
        ext.wick.grid.y = 30;
        await write(json, 'role.json', JSON.stringify(ext, null, 2));
        re.set('trump', ['gold'], 300);
        await save('merge', 'save');
        const after = JSON.parse(await disk());
        out.merge = [after.wick.grid.y, after.trump.gold];
        return out;
    });

    if (r.warns.length) console.log(`  （現有資料的警告 ${r.warns.length} 個：${r.warns.join('；')}）`);
    t.eq('預覽在第三欄：總覽表時右欄空、把手藏；選角色才出現', JSON.stringify(r.right), JSON.stringify([0, 'none', true, '', true]));
    t.eq('讀入全部角色', r.load[0], true);
    t.check('選專案根目錄：找到 public/assets', r.load[1] && r.load[2] === 'assets');
    t.check('沒改就存檔，內容一字不差', r.roundtrip);
    t.check('段落預設全部收合、標題有欄位數（玩家沒有作息段）', r.foldDefault[0] === 4 && r.foldDefault[1] && r.foldDefault[2] === 0 && /物品（1）/.test(r.foldDefault[3]), JSON.stringify(r.foldDefault));
    t.check('點段標題展開', r.foldClick);
    t.check('換角色保持段落開關', r.foldKeep);
    t.check('加欄位自動展開那一段', r.foldAdd[0] && r.foldAdd[1], JSON.stringify(r.foldAdd));
    t.eq('加欄位叫出來的空列有刪除鈕、按了收回去、不改資料', JSON.stringify(r.drop), '[true,false,true]');    t.check('全部展開', r.foldAll);
    t.eq('有警告的段標紅', JSON.stringify(r.secBad), JSON.stringify(['物品']));
    t.check('JSON 模式：整筆物件、表單換掉、預覽還在', r.jsonShow.every(Boolean), JSON.stringify(r.jsonShow));
    t.check('JSON 模式：套用、key 位置不動', r.jsonApply[0] === 777 && r.jsonApply[1] === 1 && r.jsonApply[2], JSON.stringify(r.jsonApply));
    t.check('JSON 模式：一步 undo', r.jsonUndo[0] && !r.jsonUndo[1]);
    t.check('JSON 模式：有錯不套用、留草稿', r.jsonBad[0] && r.jsonBad[1] && r.jsonBad[2] === '{"lab": ', JSON.stringify(r.jsonBad));
    t.check('切回表單警告草稿', r.jsonDraftWarn);
    t.check('JSON 模式：不是物件不套用', !r.jsonNotObj[0] && r.jsonNotObj[1]);
    t.check('換角色保持 JSON 模式、草稿丟掉', r.jsonKeep.every(Boolean), JSON.stringify(r.jsonKeep));
    t.eq('字串道具改 id 還是字串', r.invRename, '"sword-2"');
    t.eq('字串道具數量改成 3 變物件', r.invCount, JSON.stringify({id: 'sword-2', count: 3}));
    t.eq('物件道具改 id 還是物件', r.invObj, JSON.stringify({id: 'gloves_01', count: 1}));
    t.eq('加道具是字串', r.invAdd, 'apple');
    t.check('移除道具', r.invDel[0]);
    t.check('物品欄 undo 回原樣', r.invUndo);
    t.check('不存在的道具有警告、格子標紅', r.invBad[0] && r.invBad[1]);
    t.check('性格 weak 不在 wTBL 有警告', r.style);
    t.check('沒選作息：沒有卡片、一行灰字', r.schCards[0] === 0 && r.schCards[1] && r.schCards[2] > 0, JSON.stringify(r.schCards));
    t.check('＋：最後一筆後 1 小時插入（夾一小時）、沿用上一筆的地圖、選到新那筆', r.schAdd[0] >= 1 && r.schAdd[0] <= 2 && r.schAdd[1] >= 0 && r.schAdd[2], JSON.stringify(r.schAdd));
    t.check('新增的作息沒有警告', r.schAdd[3] === 0, r.schAdd[4]);
    t.eq('目的地不在路網、時間格式錯都有警告', r.schBad, 2);
    t.check('巡邏沒 route 有警告、出現路線欄', r.patrol[0] && r.patrol[1]);
    t.eq('作息 undo', r.schUndo, true);
    t.eq('卡片：沒有出發／抵達下拉、地圖欄；有目的地按鈕、出發時間可點', JSON.stringify(r.schMode), JSON.stringify([true, true, true, true]));
    t.check('路網選項依地圖分', r.navMaps);
    t.check('預覽畫出身體', r.preview >= 1, `${r.preview}`);
    t.check('預覽畫出裝備', r.previewEquip > 2, `${r.previewEquip}`);
    t.eq('預覽女角套 equip.f、男角用基準', r.previewSex, '0.2,3,4,true,0.25,1,2');
    t.eq('預覽藏頭少一張、藏頭髮再少、記住、不改資料；勾回來恢復', JSON.stringify(r.hide), JSON.stringify([1, true, '{"head":true,"hair":true}', true, false, true, '{"head":false,"hair":false}']));
    t.check('改名列出 assets 裡的引用', r.renameDlg[0], r.dlgText);
    t.check('改名列出 src 的行號', r.renameDlg[1]);
    t.eq('不列 src/old', r.renameDlg[2], false);
    t.eq('karen_2 不算引用', r.renameDlg[3], 0);
    t.eq('改名留在原位、舊 id 消失、選到新 id', JSON.stringify(r.rename), JSON.stringify([true, false, 'karen2']));
    t.eq('刪除', r.remove, false);
    t.check('新角色排在同分類最後', r.add[0]);
    t.eq('新角色的分類', r.add[1], 'npc');
    t.eq('新角色選取', r.add[2], 'npc_new');
    t.check('npc 範本有作息', r.add[3]);
    t.eq('範本沒有警告', r.add[4], 0);
    t.eq('動物範本', JSON.stringify(r.addAnimal), JSON.stringify([true, 64]));
    t.eq('不合法 id 不新增', r.badId, false);
    t.check('清單依分類、底下再依子分類 grp', r.groups.some(g => g.startsWith('NPC（')) && r.groups.some(g => g.startsWith('brooklyn（')) && r.groups.some(g => g.startsWith('玩家')) && r.groups.some(g => g.startsWith('無分類')), r.groups.join(' '));
    t.eq('總覽 NPC 頁', r.table[0], r.table[1]);
    t.check('子分類篩選：沒有的子分類 0 列、下拉在', r.tableLoc[0] === 0 && r.tableLoc[1]);
    t.check('子分類篩選：brooklyn 只列它、有子分類欄', r.tableGrp[0] === r.tableGrp[1] && r.tableGrp[0] > 0 && r.tableGrp[2], JSON.stringify(r.tableGrp));
    t.eq('換到「全部」分頁：篩選重置、沒有下拉', JSON.stringify(r.tableAll), JSON.stringify(['#all', false]));
    t.eq('右鍵：kind 標題新增子分類、子分類標題改名／刪除', JSON.stringify(r.menus), JSON.stringify([['新增子分類…'], ['改名…', '刪除…']]));
    t.eq('新增子分類：空的也畫在 kind 底下', JSON.stringify(r.grpNew), JSON.stringify(['山賊', true, true]));
    t.check('新增子分類撞名擋住', r.grpDup.includes('已經有了'), r.grpDup);
    t.eq('拖到子分類：改 grp、插在 kind 後面、計數', JSON.stringify(r.drag), JSON.stringify([true, '山賊', JSON.stringify(['kind', 'grp', 'lab']), true]));
    t.eq('拖曳 undo：grp 拿掉、空分類還在', JSON.stringify(r.dragUndo), JSON.stringify([null, true]));
    t.eq('拖到別的 kind 擋住', JSON.stringify(r.dragOther), JSON.stringify([true, 'rogue', '山賊', true]));
    t.eq('拖到 kind 標題：grp 清掉', r.dragBack, false);
    t.check('改名撞名問合併', (r.mergeAsk ?? '').includes('合併'), r.mergeAsk);
    t.eq('合併：角色移過去、舊的消失', JSON.stringify(r.merge2), JSON.stringify(['土匪', false]));
    t.eq('合併一筆 undo', r.mergeUndo, '山賊');
    t.eq('改名：角色跟著改', JSON.stringify(r.renamed), JSON.stringify(['強盜', false]));
    t.check('刪除有角色的子分類先問', (r.delAsk ?? '').includes('角色不會刪掉'), r.delAsk);
    t.eq('刪除：grp 清掉、角色留著、分類消失', JSON.stringify(r.deleted), JSON.stringify([false, true, false]));
    t.eq('刪除空的子分類不用問', r.delEmpty, false);
    t.eq('改 kind 清掉 grp', JSON.stringify(r.kindClear), JSON.stringify(['monster', false]));
    t.eq('新角色預設跟目前的子分類', r.newDefault, '土匪');
    t.eq('新角色放進子分類、排在同子分類最後、grp 在 kind 後面', JSON.stringify(r.newGrp), JSON.stringify(['土匪', true, JSON.stringify(['kind', 'grp', 'lab'])]));
    t.check('表單有子分類欄位', r.formGrp);
    t.check('總覽動物頁的欄位', r.tableAnimal.includes('掉落肉') && r.tableAnimal.includes('等級'), r.tableAnimal);
    t.eq('畫面沒有 [object …]', r.dom[0], false);
    t.eq('表單沒有多出來的文字（例如 0）', r.dom[1], false);
    t.check('清單每個角色一列', r.dom[2]);
    t.check('存檔（有警告就問）', r.saved[0] === 1 && r.saved[1] === 'npc' && r.saved[2], JSON.stringify(r.saved));
    t.eq('合併保留外部的修改', r.merge[0], 30);
    t.eq('合併保留這邊的修改', r.merge[1], 300);

    // 限定 sex：女角的部位選圖器／建議只列符合的、目前用著不符的保留標 ⚠＋警告；裝備建議（dl-equips）一樣、穿著不符警告
    const sx = await t.page.evaluate(async () => {
        const re = window.__re, S = re.S, out = {};
        const fem = Object.keys(S.data).find(k => S.data[k].sex === 'f' && S.data[k].hair);
        const pid = S.data[fem].hair;
        const other = Object.keys(S.ext.parts).find(p => S.ext.parts[p].kind === 'hair' && p !== pid);
        S.ext.parts[other].sex = 'm'; S.ext.parts[pid].sex = 'm';
        S.view = 'form'; S.json = false; S.sel = fem; re.render();
        out.warn = re.validate(fem).some(w => w.includes(pid) && w.includes('限男'));
        out.dl = [...document.querySelectorAll('#dl-hair option')].map(o => o.value).includes(other);
        const p = re.pickPart('hair', pid, 'f');
        const tiles = [...document.querySelectorAll('#dlgPart .tile')].map(t => t.dataset.id);
        out.pick = [tiles.includes(other), tiles.includes(pid), document.querySelector(`#dlgPart .tile[data-id="${pid}"] .lab`).textContent.startsWith('⚠')];
        document.getElementById('dlgPart').close();
        await p;
        delete S.ext.parts[other].sex; delete S.ext.parts[pid].sex;
        const eq = Object.keys(S.ext.items).find(i => S.ext.items[i].equip && S.ext.items[i].cat === 'CAT_HELMET');
        S.ext.items[eq].sex = 'm';
        re.render();
        out.eqDl = [...document.querySelectorAll('#dl-equips option')].map(o => o.value).includes(eq);
        re.commit(() => {S.data[fem].inv ??= {}; S.data[fem].inv.equips = [eq];});
        out.eqWarn = [re.validate(fem).some(w => w.includes(`裝備 ${eq}`) && w.includes('限男')), !!document.querySelector('#view .cells .cell.bad')];
        re.undo();
        delete S.ext.items[eq].sex;
        re.render();
        return out;
    });
    t.check('限定：部位性別不符警告', sx.warn);
    t.eq('限定：部位建議／選圖器只列符合的、目前用的保留標 ⚠', JSON.stringify([sx.dl, sx.pick]), JSON.stringify([false, [false, true, true]]));
    t.eq('限定：裝備建議不列不符的、穿著不符警告＋標紅', JSON.stringify([sx.eqDl, sx.eqWarn]), JSON.stringify([false, [true, true]]));

    // 物品欄「＋」：依 cat 分頁的道具對話框（搜尋、Ctrl＋點連續加、已有 +1、裝備篩選、點 icon 換道具）
    const ip = await t.page.evaluate(async () => {
        const re = window.__re, S = re.S, out = {};
        const dlg = () => document.querySelector('dialog.itempick');
        const tile = (id) => dlg().querySelector(`.tile[data-id="${id}"]`);
        const tabs = () => [...dlg().querySelectorAll('.tabs button')];
        const tabBtn = (t) => dlg().querySelector(`.tabs button[data-tab="${t}"]`);
        const ctrl = (el) => el.dispatchEvent(new MouseEvent('click', {bubbles: true, ctrlKey: true}));
        const items = () => S.data.trump.inv.storage.items;
        S.view = 'form'; S.json = false; S.sel = 'trump'; S.secOpen.物品 = true; S.open.inv = true; re.render();
        const before = JSON.stringify(items()), h0 = S.hi;
        const addBtns = () => [...document.querySelectorAll('#view .cells button.add')];
        addBtns()[0].click();
        const all = Object.keys(S.ext.items);
        out.open = [dlg().open, document.activeElement === dlg().querySelector('input.search'), tabBtn('#all').classList.contains('on'),
                    dlg().querySelectorAll('.tile').length === all.length, tabs()[0].textContent === `全部 ${all.length}`];
        const food = all.filter(i => S.ext.items[i].cat === 'CAT_FOOD');
        tabBtn('CAT_FOOD').click();
        out.tab = [tabBtn('CAT_FOOD').textContent === `食物 ${food.length}`, dlg().querySelectorAll('.tile').length === food.length];
        const emptyCat = ['CAT_WEAPON', 'CAT_HELMET', 'CAT_CHESTPLATE', 'CAT_GLOVES', 'CAT_BOOTS', 'CAT_NECKLACE', 'CAT_RING', 'CAT_EQUIP', 'CAT_BAG', 'CAT_FOOD', 'CAT_ITEM', 'CAT_DEVICE']
            .find(c => !all.some(i => S.ext.items[i].cat === c));
        out.empty = emptyCat ? tabBtn(emptyCat).classList.contains('empty') : true;
        out.none = !!tabBtn('#none') === all.some(i => !S.ext.items[i].cat);
        const s = dlg().querySelector('input.search');
        s.value = 'apple'; s.dispatchEvent(new Event('input'));
        out.search = [[...dlg().querySelectorAll('.tile')].map(t => t.dataset.id).includes('apple'), tabBtn('#all').textContent.endsWith(` ${all.filter(i => i.includes('apple') || String(S.ext.items[i].lab ?? '').includes('apple')).length}`)];
        tabBtn('#all').click();
        s.value = ''; s.dispatchEvent(new Event('input'));
        ctrl(tile('apple'));
        ctrl(tile('apple'));
        out.multi = [dlg().open, JSON.stringify(items().at(-1)), tile('apple').querySelector('.n')?.textContent, S.hi - h0];
        ctrl(tile('dummy'));
        out.inc = [JSON.stringify(items().filter(e => (e.id ?? e) === 'dummy')), tile('dummy').querySelector('.n')?.textContent];
        s.value = 'apple'; s.dispatchEvent(new Event('input'));
        const one = dlg().querySelectorAll('.tile').length === 1;
        s.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
        out.enter = one ? [dlg().open, JSON.stringify(items().at(-1))] : 'skip';
        while (S.hi > h0) re.undo();
        out.undo = JSON.stringify(items()) === before;

        // 裝備：只列有 equip、性別符合
        const eqs = all.filter(i => S.ext.items[i].equip);
        const helm = eqs.find(i => S.ext.items[i].cat === 'CAT_HELMET');
        S.ext.items[helm].sex = S.data.trump.sex === 'f' ? 'm' : 'f';
        addBtns()[1].click();
        const ids = [...dlg().querySelectorAll('.tile')].map(t => t.dataset.id);
        out.equips = [ids.every(i => S.ext.items[i].equip), !ids.includes(helm), ids.length === eqs.length - 1, tabBtn('CAT_FOOD').classList.contains('empty') === !eqs.some(i => S.ext.items[i].cat === 'CAT_FOOD')];
        tile(ids[0]).click();
        out.eqAdd = [dlg().open, JSON.stringify(S.data.trump.inv.equips)];
        addBtns()[1].click();
        tile(ids[0]).click();
        out.eqDup = JSON.stringify(S.data.trump.inv.equips);
        delete S.ext.items[helm].sex;
        while (S.hi > h0) re.undo();

        // 點格子 icon＝換道具（保留數量、不能連續加）
        re.commit(() => {items()[1].count = 4;});
        document.querySelectorAll('#view .cell .pick')[1].click();
        out.swapTitle = dlg().querySelector('.title').textContent;
        const cur1 = items()[1].id ?? items()[1], cat1 = S.ext.items[cur1].cat;
        out.swapCur = [dlg().querySelector('.tabs .on')?.dataset.tab === cat1, dlg().querySelector('.tile.cur')?.dataset.id === cur1];
        tabBtn('#all').click();
        ctrl(tile('apple'));
        out.swap = [dlg().open, JSON.stringify(items()[1])];
        document.querySelectorAll('#view .cell .pick')[0].click();
        tabBtn('#all').click();
        tile('apple').click();
        out.swapStr = JSON.stringify(items()[0]);
        while (S.hi > h0) re.undo();
        out.undo2 = JSON.stringify(items()) === before;
        return out;
    });
    t.eq('道具對話框：開在全部、搜尋框有焦點、列全部道具、頁籤帶數量', JSON.stringify(ip.open), JSON.stringify([true, true, true, true, true]));
    t.eq('道具對話框：切到食物頁只列食物、頁籤數量', JSON.stringify(ip.tab), JSON.stringify([true, true]));
    t.check('道具對話框：沒道具的分類反灰', ip.empty);
    t.check('道具對話框：有沒寫 cat 的道具才有「無分類」', ip.none);
    t.eq('道具對話框：搜尋篩格子、頁籤數字跟著變', JSON.stringify(ip.search), JSON.stringify([true, true]));
    t.eq('道具對話框：Ctrl＋點不關、已有的 +1、格子標數字、每點一步 undo', JSON.stringify(ip.multi), JSON.stringify([true, JSON.stringify({id: 'apple', count: 2}), '2', 2]));
    t.eq('道具對話框：已有的字串道具變 {id, count}', JSON.stringify(ip.inc), JSON.stringify([JSON.stringify([{id: 'dummy', count: 2}, 'dummy', 'dummy']), '4']));
    t.check('道具對話框：Enter 只剩一個就加它並關窗', ip.enter === 'skip' || (ip.enter[0] === false && ip.enter[1] === JSON.stringify({id: 'apple', count: 3})), JSON.stringify(ip.enter));
    t.check('道具對話框：undo 回原樣', ip.undo);
    t.eq('道具對話框：裝備只列有 equip、性別符合的', JSON.stringify(ip.equips), JSON.stringify([true, true, true, true]));
    t.check('道具對話框：點一下加裝備並關窗', ip.eqAdd[0] === false && JSON.parse(ip.eqAdd[1]).length === 1, JSON.stringify(ip.eqAdd));
    t.check('道具對話框：裝備重複點照樣多一格', JSON.parse(ip.eqDup).length === 2, ip.eqDup);
    t.eq('點格子 icon 換道具：保留數量、Ctrl 也關窗', JSON.stringify([ip.swapTitle, ip.swap]), JSON.stringify(['換成…', [false, JSON.stringify({id: 'apple', count: 4})]]));
    t.eq('點格子 icon 換道具：開在目前道具的分類、框起來', JSON.stringify(ip.swapCur), JSON.stringify([true, true]));
    t.eq('點格子 icon 換字串道具', ip.swapStr, '"apple"');
    t.check('換道具 undo 回原樣', ip.undo2);

    // 新角色選性別（人形範本才有）；表單改性別時標準身體跟著換、專屬身體不動
    const g = await t.page.evaluate(async () => {
        const re = window.__re, S = re.S, out = {}, dlg = document.getElementById('dlgAsk');
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const askNew = async (id, kind, sex) => {
            const p = re.askNew();
            for (let i = 0; i < 200 && !dlg.open; i++) await sleep(20);
            const k = dlg.querySelector('select:not([data-k])'), s = dlg.querySelector('[data-k="newSex"]');
            k.value = 'monster'; k.dispatchEvent(new Event('change'));
            out.hiddenBeast = s.hidden;
            k.value = kind; k.dispatchEvent(new Event('change'));
            out.hiddenHuman = s.hidden;
            s.value = sex;
            dlg.querySelector('input').value = id;
            dlg.close('ok');
            await p;
        };
        const part = (r) => [r.sex, r.body, r.handF, r.handB];
        await askNew('new_f', 'rogue', 'f');
        out.female = part(S.data.new_f);
        out.femaleWarn = re.validate('new_f').length;
        await askNew('new_m', 'npc', '');
        out.male = [...part(S.data.new_m), 'sex' in S.data.new_m];
        re.add('new_beast', 'monster', 'f');
        out.beast = [S.data.new_beast.sex, S.data.new_beast.body === 'body-woman', S.data.new_beast.handF];

        const pickSex = (id, v) => {
            S.view = 'form'; S.json = false; S.sel = id; S.secOpen['外觀'] = true; re.render();
            const sel = document.querySelector('#view select[data-k="sex"]');
            sel.value = v;
            sel.dispatchEvent(new Event('change'));
        };
        pickSex('new_m', 'f');
        out.toF = [S.data.new_m.sex, S.data.new_m.body];
        re.undo();
        out.undo = [S.data.new_m.sex, S.data.new_m.body];
        pickSex('new_f', '');
        out.toDefault = ['sex' in S.data.new_f, S.data.new_f.body];
        re.set('new_m', ['body'], 'rogue');
        pickSex('new_m', 'f');
        out.custom = [S.data.new_m.sex, S.data.new_m.body];
        out.fields = [re.SC.shownFields({kind: 'rogue'}).includes('sex'), re.SC.shownFields({kind: 'monster'}).includes('sex')];
        return out;
    });
    t.eq('新角色：選怪物藏性別、選人形顯示', JSON.stringify([g.hiddenBeast, g.hiddenHuman]), JSON.stringify([true, false]));
    t.eq('新角色：女角放女身體＋前後手', JSON.stringify(g.female), JSON.stringify(['f', 'body-woman', 'handF', 'handB']));
    t.eq('新角色：女角範本沒有警告', g.femaleWarn, 0);
    t.eq('新角色：男角不寫 sex、放男身體＋前後手', JSON.stringify(g.male), JSON.stringify([null, 'body-man', 'handF', 'handB', false]));
    t.eq('新角色：獸形範本不吃性別', JSON.stringify(g.beast), JSON.stringify([null, false, null]));
    t.eq('改性別：標準身體跟著換', JSON.stringify(g.toF), JSON.stringify(['f', 'body-woman']));
    t.eq('改性別：一筆 undo 一起復原', JSON.stringify(g.undo), JSON.stringify([null, 'body-man']));
    t.eq('改性別：女改回預設刪 sex、換男身體', JSON.stringify(g.toDefault), JSON.stringify([false, 'body-man']));
    t.eq('改性別：專屬身體不動', JSON.stringify(g.custom), JSON.stringify(['f', 'rogue']));
    t.eq('性別欄：盜賊固定顯示、怪物不顯示', JSON.stringify(g.fields), JSON.stringify([true, false]));
});
