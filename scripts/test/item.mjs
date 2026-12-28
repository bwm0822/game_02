// 道具編輯器（tools/item）：用 window.__ie 直接呼叫，OPFS 當假的 public/assets（無頭 Chrome 開不了資料夾選擇視窗）
import {run} from './harness.mjs'

run('item', async t => {
    // 右欄有預覽，1024 寬時中間欄太窄、JSON 框右上的按鈕會被裁掉
    await t.page.setViewport({width: 1600, height: 900});
    await t.page.goto(new URL('tools/item/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__ie);

    const r = await t.page.evaluate(async () => {
        const ie = window.__ie, S = ie.S, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        // 等對話框打開、記下標題和內容後用 value 關掉
        const answer = async (v) => {
            for (let i = 0; i < 100 && !$('dlgAsk').open; i++) await sleep(20);
            if (!$('dlgAsk').open) return null;
            const text = $('dlgAsk').textContent;
            $('dlgAsk').close(v);
            return text;
        };
        // 存檔：中途跳出的對話框依序回答，多出來的一律取消
        const save = async (...answers) => {
            let done = false;
            const p = ie.save().finally(() => {done = true;}), seen = [];
            while (!done)
            {
                if ($('dlgAsk').open) {seen.push($('dlgAsk').textContent); $('dlgAsk').close(answers.shift() ?? 'cancel');}
                await sleep(20);
            }
            await p;
            return seen;
        };

        const orig = await (await fetch('/assets/json/item.json')).text();
        const root = await navigator.storage.getDirectory();
        for await (const name of root.keys()) await root.removeEntry(name, {recursive: true});
        const assets = await root.getDirectoryHandle('assets', {create: true});
        const json = await assets.getDirectoryHandle('json', {create: true});
        const m = await assets.getDirectoryHandle('m', {create: true});
        const write = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const disk = async () => (await (await json.getFileHandle('item.json')).getFile()).text();
        await write(json, 'item.json', orig);
        await write(m, 'test.json', JSON.stringify({objs: [{loot: 'carrot'}, {loot: 'carrot_2'}]}));

        await ie.setAssets(assets);
        await ie.IC.ready;
        out.warns = ie.validateAll();
        out.load = [Object.keys(S.items).length === Object.keys(JSON.parse(orig)).length];
        // 預設摺起來，只有選到的那筆所在的組會打開
        out.defFold = [...document.querySelectorAll('#list .group')].filter(g => g.textContent.startsWith('▾')).length === (S.sel ? 1 : 0);
        out.canonical = orig === JSON.stringify(JSON.parse(orig), null, 2);

        await save('save');
        out.roundtrip = (await disk()) === orig;

        const keys0 = Object.keys(S.items['sword-1']);
        ie.set('sword-1', ['atk'], 99);
        out.edit = [S.items['sword-1'].atk, Object.keys(S.items['sword-1']).join() === keys0.join()];
        ie.set('sword-1', ['def'], 5);
        out.append = Object.keys(S.items['sword-1']).at(-1);
        ie.set('sword-1', ['def'], undefined);
        out.clear = 'def' in S.items['sword-1'];
        ie.set('sword-1', ['equip', 'x'], 4);
        out.keepUnknown = [JSON.stringify([S.items['sword-1'].equip.oy, S.items['sword-1'].equip.a]), S.items['sword-1'].equip.x];
        ie.set('raw_meat', ['grow', 'days'], 3);
        ie.set('raw_meat', ['grow', 'days'], undefined);
        out.cleanup = 'grow' in S.items.raw_meat;
        ie.undo();
        out.undoCook = S.items.raw_meat.grow?.days;
        ie.undo(); ie.undo(); ie.undo(); ie.undo(); ie.undo();
        out.undoAll = [S.items['sword-1'].atk, S.items['sword-1'].equip.x];
        ie.redo();
        out.redo = S.items['sword-1'].atk;
        ie.undo();

        ie.addEff('bow-1');
        out.addEff = S.items['bow-1'].effects?.length;
        ie.delEff('bow-1', 0);
        out.delEff = 'effects' in S.items['bow-1'];

        const bb = JSON.stringify(S.items.pot.bb);
        ie.set('pot', ['lab'], '樹');
        out.raw = JSON.stringify(S.items.pot.bb) === bb;
        ie.undo();

        const idx = Object.keys(S.items).indexOf('carrot');
        let p = ie.rename('carrot', 'carrot_x');
        const dlg = await answer('ok'); await p;
        out.rename = [Object.keys(S.items).indexOf('carrot_x') === idx, 'carrot' in S.items, S.items.seed_carrot.grow.out.id, S.sel];
        out.renameDlg = [dlg.includes('seed_carrot.grow.out.id'), dlg.includes('m/test.json'), (dlg.match(/carrot_2/g) ?? []).length];

        p = ie.remove('potato');
        const del = await answer('cancel'); await p;
        out.removeCancel = ['potato' in S.items, del.includes('seed_potato.grow.out.id')];
        p = ie.remove('mushroom');
        await answer('ok'); await p;
        out.remove = 'mushroom' in S.items;

        const lastWeapon = Object.keys(S.items).findLast(k => S.items[k].cat === 'CAT_WEAPON');
        ie.add('new_sword', 'CAT_WEAPON');
        const ks = Object.keys(S.items);
        out.add = [ks.indexOf('new_sword') === ks.indexOf(lastWeapon) + 1, S.items.new_sword.cat, S.sel];
        ie.add('bad id', 'CAT_WEAPON');
        out.badId = 'bad id' in S.items;
        ie.dup('sword-1');
        const ks2 = Object.keys(S.items);
        out.dup = [ks2.indexOf('sword-1_copy') === ks2.indexOf('sword-1') + 1, JSON.stringify(S.items['sword-1_copy']) === JSON.stringify(S.items['sword-1'])];

        ie.set('sword-2', ['gold'], 'abc');
        out.warn = ie.validate('sword-2').some(w => w.includes('不是數字'));
        out.badRef = (ie.set('seed_potato', ['grow', 'out', 'id'], 'nope'), ie.validate('seed_potato').some(w => w.includes('grow.out.id 指到不存在的道具')));
        const seen = await save('save');
        out.saveWarn = [seen[0]?.includes('個問題'), JSON.parse(await disk())['sword-2'].gold, $('dirty').hidden];

        const ext = JSON.parse(await disk());
        ext.helmet_01.equip.x = 7;
        await write(json, 'item.json', JSON.stringify(ext, null, 2));
        ie.set('sword-2', ['gold'], 25);
        ie.set('raw_meat', ['cook', 'id'], 'cooked_meat');
        const seen2 = await save('merge', 'save');
        const after = JSON.parse(await disk());
        out.merge = [seen2[0]?.includes('helmet_01'), after.helmet_01.equip.x, after['sword-2'].gold, S.items.helmet_01.equip.x];

        await ie.IC.ready;
        out.icons = [ie.IC.SHEETS.icons?.fw, ie.IC.check('🔑'), !!ie.IC.check('nope'), !!ie.IC.check('icons:99999'), ie.IC.check('cloth-hood'), ie.IC.check('icons:134')];
        out.atlas = [ie.IC.check('hero:001'), !!ie.IC.check('hero'), !!ie.IC.check('hero:1'), (await ie.IC.frameOf('hero:001'))?.f.w];

        // 選圖器：開著的時候跑 fn，回傳 [fn 的結果, 選到的值]
        const dlgI = $('dlgIcon'), q = (s) => dlgI.querySelector(s), qa = (s) => [...dlgI.querySelectorAll(s)];
        const pick = async (v, fn) => {
            const p = ie.IC.pickIcon(v);
            const r = await fn();
            if (dlgI.open) dlgI.close('cancel');
            return [r, await p];
        };
        const canvas = async () => {for (let i = 0; i < 100 && !q('.body > canvas'); i++) await sleep(20); return q('.body > canvas');};
        const labels = () => qa('.imgCell').map(c => c.lastChild.textContent);
        const cellOf = (label) => qa('.imgCell').find(c => c.lastChild.textContent === label);
        out.pickTabs = (await pick('', () => qa('.tabs button').map(b => b.textContent).join()))[0];
        out.pickImage = (await pick('macron', () => [q('.crumb').textContent, q('.imgCell.sel')?.lastChild.textContent]))[0];
        out.pickSheet = (await pick('icons:134', async () => [q('.crumb').textContent, !!await canvas()]))[0];
        out.pickNav = (await pick('macron', () => {
            cellOf('32rogues').onclick();
            const inner = labels().join();
            qa('.crumb a').find(a => a.textContent === 'roles').onclick();
            return [inner, q('.crumb').textContent, labels().join()];
        }))[0];
        out.pickAtlas = await pick('hero:001', async () => {
            const cv = await canvas();
            const k = cv.width / (await ie.IC.frameOf('hero:001')).img.width;
            const f = ie.IC.ATLASES.hero.frames.get('125'), b = cv.getBoundingClientRect();
            cv.dispatchEvent(new MouseEvent('click', {clientX: b.left + (f.x + f.w / 2) * k, clientY: b.top + (f.y + f.h / 2) * k, bubbles: true}));
            const r = [q('.crumb').parentElement.className, q('.crumb').textContent, dlgI.open, q('input').value];
            dlgI.close('ok');
            return r;
        });
        out.pickHover = (await pick('macron', async () => {
            const c = cellOf('macron');
            await new Promise(r => setTimeout(r, 300));
            c.dispatchEvent(new MouseEvent('mouseenter'));
            const info = q('.info').textContent, title = c.title;
            c.dispatchEvent(new MouseEvent('mouseleave'));
            return [info, title, q('.info').textContent];
        }))[0];
        out.iconHover = await Promise.all(['macron', 'icons:134', 'hero:125'].map(async v => {
            const el = ie.IC.iconEl(v);
            const {f} = await ie.IC.frameOf(v);
            await new Promise(r => setTimeout(r, 50));
            return el.title === `${v}　${f.w}×${f.h}`;
        }));
        out.pickCancel = (await pick('macron', () => {cellOf('melanie').onclick({currentTarget: cellOf('melanie')}); return q('.imgCell.sel').lastChild.textContent;}));

        S.view = 'table'; S.tab = 1; ie.render();
        out.table = [document.querySelectorAll('#view tbody tr').length, Object.values(S.items).filter(it => it.cat === 'CAT_WEAPON').length];
        S.view = 'form'; ie.render();
        out.form = !!document.querySelector('#view .fields');
        // 左欄收合（預設摺起來，展開的存在 localStorage，測完清掉）
        const OPEN = 'tools.item.open';
        const openKeys = () => JSON.parse(localStorage.getItem(OPEN) ?? '[]');
        const heads = () => [...document.querySelectorAll('#list .group')];
        const head = (t) => heads().find(g => g.textContent.includes(t));
        const rows = () => document.querySelectorAll('#list .item').length;
        const row = (id) => document.querySelector(`#list .item[data-id="${id}"]`);
        const altClick = (el) => el.dispatchEvent(new MouseEvent('click', {altKey: true, bubbles: true}));
        const openAll = () => {const g = heads().find(g => g.textContent.startsWith('▸')); if (g) altClick(g);};
        S.sel = 'sword-3'; ie.render();
        openAll();
        out.dom = [document.body.innerText.includes('[object'), document.querySelectorAll('#list .item').length === Object.keys(S.items).length,
                   [...document.querySelector('#view').childNodes].some(n => n.nodeType === Node.TEXT_NODE)];

        S.sel = null; S.view = 'table'; S.search = ''; ie.render();
        const n0 = rows(), nGroups = heads().length;
        altClick(head('武器'));
        out.foldAll = [rows(), openKeys().length];
        head('武器').click();
        out.unfold = [!!row('sword-3'), head('武器').textContent.startsWith('▾'), openKeys().join()];
        S.sel = 'sword-3'; S.view = 'form'; ie.render();
        head('武器').click();
        out.fold = [!row('sword-3'), S.sel, S.view, head('武器').textContent.startsWith('▸'), openKeys().includes('CAT_WEAPON')];
        S.search = 'sword-'; ie.render();
        out.foldSearch = [!!row('sword-3'), head('武器').textContent.startsWith('▾')];
        S.search = ''; ie.render();
        out.foldKeep = !row('sword-3');
        S.sel = 'sword-3'; S.view = 'form'; ie.render();
        out.foldOpen = [!!document.querySelector('#list .item.sel'), openKeys().includes('CAT_WEAPON')];
        altClick(head('防具') ?? heads().find(g => !g.textContent.includes('武器')));
        out.foldAll.push(rows() === n0, openKeys().length === nGroups);
        S.sel = null; S.view = 'table'; ie.render();
        row('sword-3').click();
        out.pick = [S.sel, S.view];
        row('sword-3').click();
        out.unpick = [S.sel, S.view];
        localStorage.removeItem(OPEN);
        return out;
    });

    // JSON 框：解析／上色
    const je = await t.page.evaluate(() => {
        const {parse, tokenize, paint} = window.__ie.JE, out = {};
        const at = (src) => {const p = parse(src); return p.err && [src.slice(p.err.tok.s, p.err.tok.e), p.err.msg, p.err.line];};
        out.lenient = JSON.stringify(parse('{a: 1, "b": [1, 2,], c: {},}').value);
        out.empty = JSON.stringify(parse('  ').value);
        out.comma = at('{\n  "a": 1\n  "b": 2\n}');
        out.unclosed = at('{"a": [1, 2}');
        out.eof = at('{"a": 1');
        out.badNum = at('{"a": 01}');
        out.bareVal = at('{"a": abc}');
        out.notObj = at('[1]');
        out.dup = at('{"a": 1, a: 2}');
        out.str = at('{"a": "x}');
        const src = '{"k": ["s", 1, true]}', toks = tokenize(src);
        out.paint = [...paint(src, toks).matchAll(/class="je-(\w+)">([^<]*)/g)].map(m => `${m[1]}:${m[2]}`).join(' ');
        return out;
    });
    t.eq('動畫下拉帶中文名', await t.page.evaluate(() => document.querySelector('#dl-anim option[value=pour]')?.label), '澆水');
    t.eq('寬鬆：裸 key、結尾逗號', je.lenient, '{"a":1,"b":[1,2],"c":{}}');
    t.eq('空白當 {}', je.empty, '{}');
    t.eq('少逗號標在下一個 key、第幾行', JSON.stringify(je.comma), JSON.stringify(['"b"', '前面少了 ,', 3]));
    t.eq('陣列沒關標在 }', je.unclosed?.[0], '}');
    t.eq('結尾沒關標在 {', JSON.stringify(je.eof), JSON.stringify(['{', '這個 { 沒有關起來', 1]));
    t.eq('不合法數字', je.badNum?.[0], '01');
    t.eq('值沒加引號', je.bareVal?.[0], 'abc');
    t.eq('最外層要是物件', je.notObj?.[1], '要是 { } 物件');
    t.eq('key 重複', je.dup?.[1], 'key 重複：a');
    t.eq('字串沒結尾', je.str?.[1], '字串沒有結尾的 "');
    t.eq('上色分類', je.paint, 'brace:{ key:"k" punc:: bracket:[ str:"s" punc:, num:1 punc:, lit:true bracket:] brace:}');

    // JSON 框：真的打字
    const ta = '#view [data-k="#raw"]';
    await t.page.evaluate(() => {const ie = window.__ie; ie.S.sel = 'pot'; ie.S.view = 'form'; ie.render();});
    await t.page.focus(ta);
    await t.page.keyboard.down('Control'); await t.page.keyboard.press('a'); await t.page.keyboard.up('Control');
    await t.page.keyboard.press('Backspace');
    await t.page.keyboard.type('{');
    await t.page.keyboard.press('Enter');
    await t.page.keyboard.type('foo: "it\'s",');
    await t.page.keyboard.press('Enter');
    await t.page.keyboard.type("bar: [1, 'x'],");
    const val = () => t.page.$eval(ta, el => el.value);
    const around = () => t.page.$eval(ta, el => el.value.slice(el.selectionStart - 2, el.selectionStart) + '|' + el.value.slice(el.selectionStart, el.selectionStart + 2));
    const typed = await t.page.$eval(ta, el => [el.value, el.closest('.je').querySelectorAll('.je-err').length]);
    t.eq('自動配對、補 key 引號、單引號換雙引號', typed[0], '{\n  "foo": "it\'s",\n  "bar": [1, "x"],\n}');
    t.eq('結尾逗號打字時不標紅', typed[1], 0);
    await t.page.keyboard.press('Tab');
    t.check('Tab 插兩個空白', (await val()).includes('"x"],  \n'));
    await t.page.keyboard.down('Shift'); await t.page.keyboard.press('Tab'); await t.page.keyboard.up('Shift');
    t.check('Shift+Tab 退一層', (await val()).includes('\n"bar"'));
    await t.page.keyboard.press('Backspace'); await t.page.keyboard.press('Backspace');
    await t.page.keyboard.type('[');
    t.eq('[ 自動補 ]', await around(), ',[|]\n');
    await t.page.keyboard.press('Backspace');
    t.eq('空配對中間 Backspace 一起刪', await around(), '],|\n}');
    await t.page.keyboard.down('Control'); await t.page.keyboard.press('z'); await t.page.keyboard.up('Control');
    t.check('Ctrl+Z 退得回去', (await val()).includes(',[]'));
    await t.page.keyboard.press('Backspace');
    await t.page.$eval(ta, el => el.blur());
    const applied = await t.page.evaluate(() => {const it = window.__ie.S.items.pot; return [it.foo, JSON.stringify(it.bar), 'bb' in it, document.querySelector('#view [data-k="#raw"]').value];});
    // bb 是已知欄位（地圖上的外觀，prefab 用），不在「其他欄位」框裡，換掉框的內容不會動到它
    t.eq('失焦套用', JSON.stringify(applied.slice(0, 3)), JSON.stringify(["it's", '[1,"x"]', true]));
    t.check('套用後整理成標準 JSON', !applied[3].includes(',\n}'));

    // JSON 框：修正規則
    const fx = await t.page.evaluate(() => {
        const {parse} = window.__ie.JE;
        const once = (src) => {const f = parse(src).err?.fix; return f ? src.slice(0, f.s) + f.text + src.slice(f.e) : null;};
        const all = (src) => {for (let n = 0, s; n < 10 && (s = once(src)) !== null; n++) src = s; return src;};
        return {
            comma: [once('{"a": 1 "b": 2}'), parse('{"a": 1 "b": 2}').err.fix.label],
            closer: [parse('{"a": [1, 2}').err.msg, once('{"a": [1, 2}')],
            colon: once('{"a" 1}'),
            eof: all('{"a": [1'),
            bare: once('{"a": abc}'),
            numKey: once('{1: 2}'),
            str: once('{"a": "x\n}'),
            junk: [once('{"a": 1;}'), parse('{"a": 1;}').err.fix.label],
            nums: all('{"a": 01, "b": 1., "c": .5, "d": 1x}'),
            none: ['{"a": ,}', '{"a": 1, a: 2}', '{} 1', '[1]', '{"a": "\\q"}'].map(once),
        };
    });
    t.eq('修正：補 ,', JSON.stringify(fx.comma), JSON.stringify(['{"a": 1, "b": 2}', '補上 ,']));
    t.eq('括號種類錯：這裡應該是 ]', JSON.stringify(fx.closer), JSON.stringify(['這裡應該是 ]', '{"a": [1, 2]}']));
    t.eq('修正：補 :', fx.colon, '{"a": 1}');
    t.eq('修正：沒關的一層一層補', fx.eof, '{"a": [1]}');
    t.eq('修正：值加引號', fx.bare, '{"a": "abc"}');
    t.eq('修正：數字 key 加引號', fx.numKey, '{"1": 2}');
    t.eq('修正：字串在行尾補 "', fx.str, '{"a": "x"\n}');
    t.eq('修正：刪掉不認識的字元', JSON.stringify(fx.junk), JSON.stringify(['{"a": 1}', '刪掉 ;']));
    t.eq('修正：不合法數字', fx.nums, '{"a": 1, "b": 1, "c": 0.5, "d": "1x"}');
    t.eq('修不了的沒有修正', JSON.stringify(fx.none), JSON.stringify([null, null, null, null, null]));

    // JSON 框：右上角按鈕
    const btn = '#view .je:has([data-k="#raw"]) > button';
    const setText = (s) => t.page.evaluate((s) => {document.execCommand('selectAll'); document.execCommand('insertText', false, s);}, s);
    const btnState = () => t.page.$eval(btn, el => {
        const r = el.getBoundingClientRect(), box = el.parentNode.querySelector('textarea').getBoundingClientRect(), off = getComputedStyle(el).visibility === 'hidden';
        return [off ? '' : el.textContent, el.title, !off && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el && r.bottom <= box.top && Math.abs(r.right - box.right) < 1];
    });
    await t.page.focus(ta);
    await setText('{"bb": 1}');
    t.eq('沒錯不顯示按鈕', (await btnState())[0], '');
    await setText('{"bb": 1 2}');
    let b = await btnState();
    t.eq('修得了顯示 [修正]（在框外）、提示怎麼改',JSON.stringify(b), JSON.stringify(['修正', '補上 ,（第 1 行：前面少了 ,）', true]));
    t.eq('只有出錯的 token 紅', await t.page.$eval(ta, el => [...el.closest('.je').querySelectorAll('.je-err')].map(e => e.textContent).join()), '2');
    await t.page.click(btn);
    t.eq('按修正', JSON.stringify(await t.page.$eval(ta, el => [el.value, document.activeElement === el])), JSON.stringify(['{"bb": 1, 2}', true]));
    await t.page.click(btn); await t.page.click(btn);
    b = await btnState();
    t.eq('一次修一個、修到修不了變 [錯誤]', JSON.stringify([await val(), b[0], b[1]]), JSON.stringify(['{"bb": 1, "2":}', '錯誤', '第 1 行：這裡應該是值']));
    await t.page.click(btn);
    t.eq('[錯誤] 按了不會動', await val(), '{"bb": 1, "2":}');
    await t.page.keyboard.down('Control'); await t.page.keyboard.press('z'); await t.page.keyboard.press('z'); await t.page.keyboard.up('Control');
    t.eq('修正可以 Ctrl+Z', await val(), '{"bb": 1, 2}');

    // JSON 框：有錯失焦留草稿
    await setText('{"bb": 1 2}');
    await t.page.$eval(ta, el => el.blur());
    const draft = await t.page.evaluate(async () => {
        const ie = window.__ie, S = ie.S, q = () => document.querySelector('#view [data-k="#raw"]');
        const keep = 'foo' in S.items.pot;
        ie.render();
        const out = [keep, q().value, q().closest('.je').querySelector('button').classList.contains('off')];
        const p = ie.save();
        for (let i = 0; i < 100 && !document.getElementById('dlgAsk').open; i++) await new Promise(r => setTimeout(r, 20));
        out.push(document.getElementById('dlgAsk').textContent.includes('還沒套用（#raw）第 1 行：前面少了 ,'));
        document.getElementById('dlgAsk').close('cancel');
        await p;
        S.sel = 'sword-1'; ie.render(); S.sel = 'pot'; ie.render(); S.open['#raw'] = true; ie.render();
        out.push(q().value.includes('"bb": 1 2'), Object.keys(S.drafts).length);
        return out;
    });
    t.check('有錯不套用', draft[0]);
    t.eq('重繪後草稿還在', draft[1], '{"bb": 1 2}');
    t.eq('草稿的按鈕還在', draft[2], false);
    t.check('存檔時警告有未套用的草稿和原因', draft[3]);
    t.eq('換道具草稿丟掉', JSON.stringify(draft.slice(4)), JSON.stringify([false, 0]));
    await t.page.focus(ta);
    await setText('{"bb": 1 2}');
    await t.page.$eval(ta, el => el.blur());
    await t.page.click(btn);
    t.eq('失焦後按修正會回到框裡', JSON.stringify(await t.page.$eval(ta, el => [el.value, document.activeElement === el])), JSON.stringify(['{"bb": 1, 2}', true]));
    await t.page.$eval(ta, el => el.blur());
    await t.page.evaluate(() => window.__ie.undo());

    // 框的收合
    const fold = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const box = (label) => [...document.querySelectorAll('#view .box')].find(b => b.querySelector('.bar').textContent.replace(/^[▶▼]/, '').startsWith(label));
        const st = (label) => {const b = box(label); return b && (b.querySelector('.bar .arrow')?.textContent ?? '-');};
        const go = (id) => {S.sel = id; S.view = 'form'; ie.render();};
        go('pot');
        const dev0 = st('裝置');
        go('raw_meat');
        out.def = [dev0, st('效果'), box('效果').querySelectorAll('.card').length, box('效果').querySelector('.bar').textContent.includes('效果（1）')];
        box('效果').querySelector('.bar').click();
        out.click = [st('效果'), box('效果').querySelectorAll('.card').length];
        ie.set('raw_meat', ['gold'], 7);
        out.keep = st('效果');
        ie.undo();
        go('pot');
        box('裝置').querySelector('.bar').click();
        out.close = [st('裝置'), !!box('裝置').querySelector('.fields')];
        go('sword-2'); go('pot');
        const dev1 = st('裝置');
        go('raw_meat');
        out.reset = [st('效果'), dev1];
        go('sword-2');
        out.equip = [st('裝備圖'), box('裝備圖').querySelector('.bar').textContent.replace(/^[▶▼]/, '').startsWith('裝備圖（4）'), box('裝備圖').querySelector('.bar [title]')?.title, box('效果').querySelector('.bar [title]')?.title];
        ie.addEff('sword-2');
        out.addEff = [st('效果'), box('效果').querySelectorAll('.card').length];
        ie.undo();
        go('wood');
        const drop0 = st('掉落圖');
        box('掉落圖').querySelector('button').click();
        out.create = [drop0, st('掉落圖')];
        ie.undo();
        // 其他欄位先放一個 key（bb 是已知欄位了，pot 本身沒有不認識的 key），換道具再回來照規則展開
        ie.set('pot', ['zz0'], 0);
        go('sword-2'); go('pot');
        const raw0 = st('其他欄位');
        ie.set('pot', ['zz'], 1); ie.set('pot', ['zz2'], 2);
        out.tips = [document.querySelector('#view .fields > .k[title="gold"]')?.textContent, document.querySelector('#view .fields > .k[title="device.type"]')?.textContent];
        out.freeze = [raw0, st('其他欄位'), box('其他欄位').querySelector('.bar').textContent.includes('（3）')];
        ie.undo(); ie.undo(); ie.undo();
        return out;
    });
    t.eq('預設：1 個 key 展開、array 收合、收合時看得到個數', JSON.stringify(fold.def), JSON.stringify(['▼', '▶', 0, true]));
    t.eq('點標題列展開', JSON.stringify(fold.click), JSON.stringify(['▼', 1]));
    t.eq('改欄位後還開著', fold.keep, '▼');
    t.eq('點標題列收合', JSON.stringify(fold.close), JSON.stringify(['▶', false]));
    t.eq('換道具照規則重算', JSON.stringify(fold.reset), JSON.stringify(['▶', '▼']));
    t.eq('超過一個 key 收合、標題不寫 key、hover 才看得到', JSON.stringify(fold.equip), JSON.stringify(['▶', true, 'equip', 'effects']));
    t.eq('沒建立的不能收、按建立自動展開', JSON.stringify(fold.create), JSON.stringify(['-', '▼']));
    t.eq('新增效果自動展開', JSON.stringify(fold.addEff), JSON.stringify(['▼', 2]));
    t.eq('hover 中文欄位名看得到 key', JSON.stringify(fold.tips), JSON.stringify(['價格', 'type']));
    t.eq('內容變多不會自己收起來', JSON.stringify(fold.freeze), JSON.stringify(['▼', '▼', true]));

    // 整筆 JSON 模式
    const full = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const btn = (text) => [...document.querySelectorAll('#view .head button')].find(b => b.textContent === text);
        const ta = () => document.querySelector('#view textarea[data-k="#full"]');
        const fire = (v) => {ta().value = v; ta().dispatchEvent(new Event('input')); ta().dispatchEvent(new Event('change'));};
        S.sel = 'raw_meat'; S.view = 'form'; ie.render();
        btn('JSON').click();
        out.show = [!!ta(), !document.querySelector('#view .fields'), JSON.parse(ta().value).lab === S.items.raw_meat.lab];
        fire(JSON.stringify({...S.items.raw_meat, gold: 123}));
        out.apply = S.items.raw_meat.gold;
        ie.undo();
        fire('{');
        out.bad = [S.items.raw_meat.gold !== 123, !!S.drafts['#full']];
        S.sel = 'pot'; ie.render();
        out.keep = [!!ta(), JSON.parse(ta().value).lab === S.items.pot.lab];
        btn('表單').click();
        out.back = !!document.querySelector('#view .fields');
        return out;
    });
    t.check('道具 JSON 模式：整筆物件、表單換掉', full.show.every(Boolean), JSON.stringify(full.show));
    t.eq('道具 JSON 模式：套用', full.apply, 123);
    t.check('道具 JSON 模式：有錯不套用、留草稿', full.bad.every(Boolean));
    t.check('道具 JSON 模式：換道具保持', full.keep.every(Boolean));
    t.check('切回表單', full.back);

    // 下拉選單：有值也列全部、打字才篩選
    const key = '#view input[data-combo="dl-key"]';
    await t.page.evaluate(() => {const ie = window.__ie; ie.S.sel = 'raw_meat'; ie.S.view = 'form'; ie.render(); ie.S.open.effects = true; ie.render();});
    await t.page.click(key);
    const pop = () => t.page.evaluate(() => {
        const p = document.querySelector('.combo');
        return {shown: !p.hidden, n: p.children.length, total: document.getElementById('dl-key').options.length,
                cur: p.querySelector('.cur')?.firstChild.textContent, all: [...p.children].map(c => c.firstChild.textContent)};
    });
    let p = await pop();
    t.check('有值時點開列出全部選項', p.shown && p.n === p.total && p.n > 5);
    t.eq('目前的值有標出來', p.cur, 'hunger');
    await t.page.keyboard.press('Escape');
    t.eq('Esc 關掉', (await pop()).shown, false);
    await t.page.keyboard.down('Control'); await t.page.keyboard.press('a'); await t.page.keyboard.up('Control');
    await t.page.keyboard.type('max');
    p = await pop();
    t.check('打字才篩選', p.shown && p.n < p.total && p.all.every(v => v.toLowerCase().includes('max')));
    await t.page.keyboard.press('ArrowDown');
    await t.page.keyboard.press('Enter');
    t.eq('上下鍵＋Enter 選了就套用', await t.page.evaluate(() => window.__ie.S.items.raw_meat.effects[0].key), p.all[0]);
    t.eq('選完關掉', (await pop()).shown, false);
    await t.page.evaluate(() => window.__ie.undo());

    // equip 的手腕位移 wristF／wristB（nums、選填）：沒值不顯示（武器也是）、加欄位叫出來；只寫有填的、清空刪掉並藏回去、不進「其他」、亂填警告
    const wr = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const inp = (k) => document.querySelector(`#view input[data-k="${k}"]`);
        const fire = (k, v) => {const el = inp(k); el.value = v; el.dispatchEvent(new Event('change'));};
        const rows = () => ['wristF', 'wristB'].map(w => !!inp(`equip.${w}.x`));
        const add = (f) => {const s = document.querySelector('#view select[data-k="equip.#add"]'); s.value = f; s.dispatchEvent(new Event('change'));};
        const raw = () => document.querySelector('#view textarea[data-k="equip.#raw"]')?.value ?? '';
        const armor = Object.keys(S.items).find(id => S.items[id].cat === 'CAT_HELMET' && S.items[id].equip && !S.items[id].equip.wristB);
        const wp = Object.keys(S.items).find(id => S.items[id].cat === 'CAT_WEAPON' && S.items[id].equip && !S.items[id].equip.wristF && !S.items[id].equip.wristB);
        S.view = 'form'; S.json = false; S.sel = wp; ie.render(); S.open.equip = true; ie.render();
        out.weapon = rows();
        add('wristF');
        fire('equip.wristF.x', '5');
        out.one = JSON.stringify(S.items[wp].equip.wristF);
        fire('equip.wristF.a', '30');
        out.two = [JSON.stringify(S.items[wp].equip.wristF), raw().includes('wrist')];
        fire('equip.wristF.x', ''); fire('equip.wristF.a', '');
        out.clear = ['wristF' in S.items[wp].equip, rows()[0]];
        S.sel = armor; ie.render(); S.open.equip = true; ie.render();
        out.armor = rows();
        ie.set(armor, ['equip', 'wristB'], {y: 2});
        out.armorSet = [rows(), inp('equip.wristB.y').value];
        ie.set(armor, ['equip', 'wristB'], {y: 'z', s: 1});
        out.warn = ie.validate(armor).filter(w => w.includes('equip.wristB')).length;
        ie.undo(); ie.undo();
        out.undo = 'wristB' in S.items[armor].equip;
        return out;
    });
    t.eq('手腕位移：武器沒值也不顯示', JSON.stringify(wr.weapon), '[false,false]');
    t.eq('手腕位移：加欄位叫出來、只填 x 只寫 x', wr.one, '{"x":5}');
    t.eq('手腕位移：再填 a、不進「其他」', JSON.stringify(wr.two), JSON.stringify(['{"x":5,"a":30}', false]));
    t.eq('手腕位移：清空刪掉、藏回去', JSON.stringify(wr.clear), '[false,false]');
    t.eq('手腕位移：護具沒值不顯示、有值才顯示', JSON.stringify([wr.armor, wr.armorSet]), JSON.stringify([[false, false], [[false, true], '2']]));
    t.eq('手腕位移：不是數字／多的 key 警告', wr.warn, 2);
    t.eq('手腕位移：undo', wr.undo, false);

    // 噴發點 equip.tip（nums arr、選填）：只有武器／手持道具的加欄位有；寫成 [u,v]、空的補預設、刪除鈕刪掉、亂填警告
    const tp = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const inp = (k) => document.querySelector(`#view input[data-k="${k}"]`);
        const fire = (k, v) => {const el = inp(k); el.value = v; el.dispatchEvent(new Event('change'));};
        const opts = () => [...(document.querySelector('#view select[data-k="equip.#add"]')?.options ?? [])].map(o => o.value);
        const add = (f) => {const s = document.querySelector('#view select[data-k="equip.#add"]'); s.value = f; s.dispatchEvent(new Event('change'));};
        const helm = Object.keys(S.items).find(id => S.items[id].cat === 'CAT_HELMET' && S.items[id].equip);
        const wp = Object.keys(S.items).find(id => S.items[id].cat === 'CAT_WEAPON' && S.items[id].equip && !S.items[id].equip.tip);
        S.view = 'form'; S.json = false; S.sel = helm; ie.render(); S.open.equip = true; ie.render();
        out.helm = opts().includes('tip');
        S.sel = wp; ie.render(); S.open.equip = true; ie.render();
        out.weapon = [opts().includes('tip'), !!inp('equip.tip.u')];
        add('tip');
        out.ph = [inp('equip.tip.u').placeholder, inp('equip.tip.v').placeholder];
        fire('equip.tip.u', '1');
        out.one = JSON.stringify(S.items[wp].equip.tip);
        fire('equip.tip.v', '0.2');
        out.two = JSON.stringify(S.items[wp].equip.tip);
        out.ok = ie.validate(wp).some(w => w.includes('equip.tip'));
        document.querySelector('#view button[data-del="equip.tip"]').click();
        out.del = ['tip' in S.items[wp].equip, !!inp('equip.tip.u')];
        ie.set(wp, ['equip', 'tip'], {u: 1});
        out.warn = ie.validate(wp).some(w => w.includes('equip.tip 應該是 [u, v]'));
        ie.undo(); ie.undo(); ie.undo(); ie.undo();
        out.undo = 'tip' in S.items[wp].equip;
        return out;
    });
    t.eq('噴發點：護具不列、武器加欄位有、沒值不顯示', JSON.stringify([tp.helm, tp.weapon]), JSON.stringify([false, [true, false]]));
    t.eq('噴發點：灰字＝預設上緣中間', JSON.stringify(tp.ph), JSON.stringify(['0.5', '0']));
    t.eq('噴發點：只填 u＝[u, 預設 v]、再填 v', JSON.stringify([tp.one, tp.two]), JSON.stringify(['[1,0]', '[1,0.2]']));
    t.eq('噴發點：合法不警告、刪除鈕刪掉藏回去、不是陣列警告、undo', JSON.stringify([tp.ok, tp.del, tp.warn, tp.undo]), JSON.stringify([false, [false, false], true, false]));

    // 選填的 equip 子欄位（女版 f／後片 back／藏頭髮 hideHair）：沒值不顯示（護具也是）、框裡「加欄位」叫出來、空列刪除收回去、有值刪除鈕刪值藏回去
    const fv = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const inp = (k) => document.querySelector(`#view input[data-k="${k}"]`);
        const fire = (k, v) => {const el = inp(k); el.value = v; el.dispatchEvent(new Event('change'));};
        const del = (f = 'f') => document.querySelector(`#view button[data-del="equip.${f}"]`);
        const add = () => document.querySelector('#view select[data-k="equip.#add"]');
        const addF = (f) => {add().value = f; add().dispatchEvent(new Event('change'));};
        const raw = () => document.querySelector('#view textarea[data-k="equip.#raw"]')?.value ?? '';
        const armor = Object.keys(S.items).find(id => ['CAT_HELMET', 'CAT_CHESTPLATE', 'CAT_GLOVES', 'CAT_BOOTS'].includes(S.items[id].cat) && S.items[id].equip?.scale !== undefined
            && ['f', 'back', 'hideHair', 'wristF', 'wristB'].every(f => S.items[id].equip[f] === undefined));
        const withF = Object.keys(S.items).find(id => S.items[id].equip?.f);
        S.view = 'form'; S.json = false; S.sel = armor; ie.render(); S.open.equip = true; ie.render();
        const e = S.items[armor].equip;
        out.armorAdd = [[...(add()?.options ?? [])].map(o => o.value).join(','), !!inp('equip.f.scale'), !!inp('equip.back'), !!inp('equip.hideHair')];
        addF('f');
        out.added = [!!inp('equip.f.scale'), 'f' in e, [...add().options].some(o => o.value === 'f'),
                     inp('equip.f.scale').placeholder === String(e.scale), inp('equip.f.y').placeholder === String(e.y)];
        const drop = document.querySelector('#view button[data-drop="equip.f"]');
        out.dropEmpty = [!!drop, document.querySelectorAll('#view .nums button').length];
        drop.click();
        out.dropped = [!!inp('equip.f.scale'), 'f' in e];
        addF('f');
        fire('equip.f.y', '3');
        out.set = [JSON.stringify(S.items[armor].equip.f), !!document.querySelector('#view button[data-drop="equip.f"]'), !!del(), raw().includes('"f"')];
        del().click();
        out.del = ['f' in S.items[armor].equip, !!inp('equip.f.scale')];
        // 後片：有值時有刪除鈕、按了拿掉藏回去
        addF('back');
        fire('equip.back', 'zz-back');
        out.back = [S.items[armor].equip.back, !!del('back')];
        del('back').click();
        out.back.push('back' in S.items[armor].equip, !!inp('equip.back'));
        // 藏頭髮：勾了有刪除鈕；取消勾選＝刪除、藏回去
        const hh = () => inp('equip.hideHair');
        const tick = (v) => {hh().checked = v; hh().dispatchEvent(new Event('change'));};
        addF('hideHair'); tick(true);
        out.hair = [S.items[armor].equip.hideHair, !!del('hideHair')];
        del('hideHair').click();
        out.hair.push('hideHair' in S.items[armor].equip, !!hh());
        addF('hideHair'); tick(true); tick(false);
        out.hair.push('hideHair' in S.items[armor].equip, !!hh());
        S.sel = withF; ie.render(); S.open.equip = true; ie.render();
        out.raw = [!!inp('equip.f.scale'), raw().includes('"f"')];
        ie.set(withF, ['equip', 'f', 'w'], 1);
        out.warn = ie.validate(withF).some(w => w.includes('equip.f 只能有'));
        ie.undo();
        S.sel = armor; ie.render(); S.open.equip = true; ie.render();
        // 最上層加欄位的空列也能收回去；強制顯示（分類建議）的空列沒有鈕
        const top = document.querySelector('#view .fields > select:not([data-k])');
        const tk = [...top.options].map(o => o.value).find(v => v && !['equip', 'drop', 'light', 'cook', 'make', 'device', 'effects'].includes(v));
        const before = JSON.stringify(S.items[armor]);
        top.value = tk; top.dispatchEvent(new Event('change'));
        const tb = document.querySelector(`#view button[data-drop="${tk}"]`);
        tb?.click();
        out.top = [!!tb, !!document.querySelector(`#view [data-k="${tk}"]`), JSON.stringify(S.items[armor]) === before,
                   !!document.querySelector('#view button[data-drop="def"]')];
        return out;
    });
    t.eq('選填：護具沒值五個都藏、列在框裡加欄位', JSON.stringify(fv.armorAdd), JSON.stringify([',f,back,hideHair,wristF,wristB', false, false, false]));
    t.eq('女版：加欄位叫出來（不寫檔）、選項拿掉、灰字＝基準', JSON.stringify(fv.added), '[true,false,false,true,true]');
    t.eq('女版：空列有一顆刪除鈕', JSON.stringify(fv.dropEmpty), '[true,1]');
    t.eq('女版：空列按刪除收回去', JSON.stringify(fv.dropped), '[false,false]');
    t.eq('女版：只填 y 只寫 y、有值時是刪值那顆、不進「其他」', JSON.stringify(fv.set), JSON.stringify(['{"y":3}', false, true, false]));
    t.eq('女版：刪除拿掉 f、藏回去', JSON.stringify(fv.del), '[false,false]');
    t.eq('後片：有值有刪除鈕、按了拿掉藏回去', JSON.stringify(fv.back), JSON.stringify(['zz-back', true, false, false]));
    t.eq('藏頭髮：勾了有刪除鈕、刪除／取消勾選都拿掉藏回去', JSON.stringify(fv.hair), JSON.stringify([true, true, false, false, false, false]));
    t.eq('女版：現有的 f 顯示、不進「其他」', JSON.stringify(fv.raw), '[true,false]');
    t.eq('女版：多的 key 警告', fv.warn, true);
    t.eq('加欄位：最上層空列能收回去、不改資料、強制顯示的沒鈕', JSON.stringify(fv.top), '[true,false,true,false]');

    // 限定 sex：預設不顯示、最上層加欄位叫出來；有值時預覽鎖那個性別、equip 框加欄位不列女版、有 f 警告、穿著的 NPC 性別不符警告、總覽防具欄
    const sx = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const top = () => [...document.querySelectorAll('#view .fields > select:not([data-k])')].at(-1);
        const sel = () => document.querySelector('#view select[data-k="sex"]');
        const eqAdd = () => [...(document.querySelector('#view select[data-k="equip.#add"]')?.options ?? [])].map(o => o.value);
        const btn = (s) => document.querySelector(`#right button[data-sex="${s}"]`);
        const worn = Object.values(S.roles).flatMap(r => r.inv?.equips ?? []).map(e => e?.id ?? e);
        const id = Object.keys(S.items).find(k => S.items[k].cat === 'CAT_HELMET' && !S.items[k].equip?.f && !S.items[k].sex && worn.includes(k));
        const fid = Object.keys(S.items).find(k => S.items[k].equip?.f && !S.items[k].sex);
        const wearer = Object.entries(S.roles).find(([, r]) => (r.inv?.equips ?? []).some(e => (e?.id ?? e) === id) && (r.sex ?? 'm') === 'm')?.[0];
        ie.setSex('m');
        S.view = 'form'; S.json = false; S.sel = id; ie.render(); S.open.equip = true; ie.render();
        out.hidden = [!!sel(), [...top().options].some(o => o.value === 'sex'), eqAdd().includes('f')];
        top().value = 'sex'; top().dispatchEvent(new Event('change'));
        sel().value = 'f'; sel().dispatchEvent(new Event('change'));
        out.set = [S.items[id].sex, document.querySelector('#right .cap').textContent.includes('限女'), btn('f').classList.contains('on'), btn('m').disabled, eqAdd().includes('f'), S.sex];
        out.wornWarn = ie.validate(id).some(w => w.startsWith(`${wearer} 穿著`));
        S.view = 'table'; S.tab = 2; ie.render();
        out.table = [...document.querySelectorAll('#view th')].some(th => th.textContent.includes('限定')) && document.querySelector('#view').textContent.includes('限女');
        S.view = 'form'; ie.render();
        ie.undo();
        out.undo = [S.items[id].sex, ie.validate(id).some(w => w.includes('穿著'))];
        ie.set(fid, ['sex'], 'f');
        out.fWarn = ie.validate(fid).some(w => w.includes('equip.f 不會用到'));
        ie.undo();
        return out;
    });
    t.eq('限定：預設不顯示、加欄位有、equip 加欄位有女版', JSON.stringify(sx.hidden), '[false,true,true]');
    t.eq('限定：設限女、預覽鎖女且男鈕灰、equip 加欄位不列女版、不動記住的性別', JSON.stringify(sx.set), JSON.stringify(['f', true, true, true, false, 'm']));
    t.check('限定：穿著的男 NPC 警告', sx.wornWarn);
    t.check('限定：防具總覽有限定欄', sx.table);
    t.eq('限定：undo', JSON.stringify(sx.undo), JSON.stringify([undefined, false]));
    t.check('限定：有 sex 又有 f 警告', sx.fWarn);

    // 數字欄 ↑↓：照設定步進（scale 0.01、y 0.25、int 1），空的從灰字起跳，同一格連按併成一步 undo，點別的地方就斷開
    const armorId = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S;
        const id = Object.keys(S.items).find(k => S.items[k].cat === 'CAT_HELMET' && typeof S.items[k].equip?.scale === 'number' && typeof S.items[k].equip?.y === 'number' && !S.items[k].equip.f);
        S.view = 'form'; S.json = false; S.sel = id; ie.render(); S.open.equip = true; ie.render();
        return id;
    });
    const eq0 = await t.page.evaluate((id) => structuredClone(window.__ie.S.items[id]), armorId);
    const press = async (k, sel, n = 1) => {await t.page.focus(`#view input[data-k="${sel}"]`); for (let i = 0; i < n; i++) await t.page.keyboard.press(k);};
    const it = () => t.page.evaluate((id) => structuredClone(window.__ie.S.items[id]), armorId);
    await press('ArrowUp', 'equip.scale', 3);
    const a1 = await it();
    await press('ArrowDown', 'equip.y');
    const a2 = await it();
    await press('ArrowUp', 'gold', 2);
    const a3 = await it();
    await t.page.evaluate(() => window.__ie.undo());
    const u1 = await it();
    await t.page.evaluate(() => window.__ie.undo());
    const u2 = await it();
    await t.page.evaluate(() => window.__ie.undo());
    const u3 = await it();
    const r2 = (v) => Math.round(v * 100) / 100;
    t.eq('↑↓：scale 一下 0.01', r2(a1.equip.scale), r2(eq0.equip.scale + 0.03));
    t.eq('↑↓：y 一下 0.25', a2.equip.y, eq0.equip.y - 0.25);
    t.eq('↑↓：int 一下 1', a3.gold, (eq0.gold ?? 0) + 2);
    t.eq('↑↓：同一格連按一步 undo、換格子斷開', JSON.stringify([u1.gold, u2.equip.y, u3.equip.scale]), JSON.stringify([eq0.gold, eq0.equip.y, eq0.equip.scale]));
    t.eq('↑↓：重畫後焦點還在原格', await t.page.evaluate(() => document.activeElement?.dataset.k), 'gold');
    await t.page.evaluate(() => {const ie = window.__ie, s = document.querySelector('#view select[data-k="equip.#add"]'); s.value = 'f'; s.dispatchEvent(new Event('change'));});
    await press('ArrowUp', 'equip.f.scale');
    t.eq('↑↓：空格從灰字（男版）起跳', r2((await it()).equip.f?.scale), r2(eq0.equip.scale + 0.01));
    await t.page.evaluate(() => window.__ie.undo());

    // 右欄預覽：套在玩家角色、男女切換記住、沒 equip 有提示、總覽／沒選藏起來
    const pv = await t.page.evaluate(() => {
        const ie = window.__ie, S = ie.S, out = {};
        const cap = () => document.querySelector('#right .cap')?.textContent ?? null;
        S.view = 'form'; S.sel = 'sword-1'; ie.setSex('m');
        out.m = [cap(), !!document.querySelector('#right .pv canvas')];
        ie.setSex('f');
        const fItem = Object.keys(S.items).find(id => S.items[id].equip?.f), baseItem = Object.keys(S.items).find(id => S.items[id].equip && !S.items[id].equip.f);
        out.f = [cap(), localStorage.getItem('tools.item.sex')];
        S.sel = fItem; ie.render(); out.f.push(cap().includes('用女版 f'));
        S.sel = baseItem; ie.render(); out.f.push(cap().includes('沒有 f'));
        ie.setSex('m');
        S.sel = 'raw_meat'; ie.render();
        out.none = [cap().includes('沒有 equip'), !!document.querySelector('#right .pv canvas')];
        S.view = 'table'; ie.render();
        out.table = document.getElementById('right').childElementCount;
        S.view = 'form'; S.sel = null; ie.render();
        out.empty = document.getElementById('right').childElementCount;
        return out;
    });
    t.eq('預覽：男套 wick、有畫布', JSON.stringify(pv.m), JSON.stringify(['套在 wick', true]));
    t.eq('預覽：女套 mary、記住、有 f／沒 f 的提示', JSON.stringify(pv.f), JSON.stringify(['套在 mary（沒有 f，用基準數字）', 'f', true, true]));
    t.eq('預覽：沒 equip 有提示、還是畫人偶', JSON.stringify(pv.none), JSON.stringify([true, true]));
    t.eq('預覽：總覽、沒選道具時藏起來', JSON.stringify([pv.table, pv.empty]), '[0,0]');

    if (r.warns.length) console.log(`  （現有資料的警告 ${r.warns.length} 個：${r.warns.join('；')}）`);
    t.eq('讀入全部道具', r.load[0], true);
    t.check('item.json 是 JSON.stringify(…, null, 2) 格式', r.canonical);
    t.check('沒改就存檔，內容一字不差', r.roundtrip);
    t.eq('改欄位', r.edit[0], 99);
    t.check('改欄位不動 key 順序', r.edit[1]);
    t.eq('新欄位接在最後', r.append, 'def');
    t.eq('清空欄位會刪 key', r.clear, false);
    t.eq('改 equip.x 不動其他 key', r.keepUnknown[0], JSON.stringify([0.85, 90]));
    t.eq('清空 grow.days 連 grow 一起刪', r.cleanup, false);
    t.eq('undo 一步', r.undoCook, 3);
    t.eq('undo 到底', JSON.stringify(r.undoAll), JSON.stringify([6, null]));
    t.eq('redo', r.redo, 99);
    t.eq('新增效果', r.addEff, 1);
    t.eq('刪光效果連 effects 一起刪', r.delEff, false);
    t.check('不認識的 bb 原封不動', r.raw);
    t.eq('改名留在原位、舊 id 消失', JSON.stringify(r.rename.slice(0, 2)), JSON.stringify([true, false]));
    t.eq('改名一起改種子的 grow.out.id', r.rename[2], 'carrot_x');
    t.eq('改名後選到新 id', r.rename[3], 'carrot_x');
    t.check('改名對話框列出 item.json 裡的引用', r.renameDlg[0]);
    t.check('改名對話框列出其他檔案', r.renameDlg[1]);
    t.eq('carrot_2 不算引用', r.renameDlg[2], 0);
    t.eq('刪除取消', r.removeCancel[0], true);
    t.check('刪除對話框列出引用', r.removeCancel[1]);
    t.eq('刪除', r.remove, false);
    t.check('新道具排在同分類最後', r.add[0]);
    t.eq('新道具的分類', r.add[1], 'CAT_WEAPON');
    t.eq('新道具選取', r.add[2], 'new_sword');
    t.eq('不合法 id 不新增', r.badId, false);
    t.check('複製排在原道具後面、內容一樣', r.dup[0] && r.dup[1]);
    t.check('數字欄位填文字有警告', r.warn);
    t.check('指到不存在的道具有警告', r.badRef);
    t.check('存檔前跳出問題清單', r.saveWarn[0]);
    t.eq('只警告、仍然可以存', r.saveWarn[1], 'abc');
    t.eq('存完不再標未存檔', r.saveWarn[2], true);
    t.check('外部改過會提示是哪個道具', r.merge[0]);
    t.eq('合併保留外部的修改', r.merge[1], 7);
    t.eq('合併保留這邊的修改', r.merge[2], 25);
    t.eq('合併後畫面上也是新的', r.merge[3], 7);
    t.eq('讀 textures.json 的 spritesheet', r.icons[0], 32);
    t.eq('emoji icon 沒問題', r.icons[1], '');
    t.check('不認識的 key 有警告', r.icons[2]);
    t.check('格子超出範圍有警告', r.icons[3]);
    t.eq('單張圖 key 沒問題', r.icons[4], '');
    t.eq('sheet:格子 沒問題', r.icons[5], '');
    t.eq('atlas:frame 保留前導零', r.atlas[0], '');
    t.check('atlas 沒寫 frame 有警告', r.atlas[1]);
    t.check('atlas frame 不存在有警告', r.atlas[2]);
    t.eq('atlas frame 畫得出來', r.atlas[3], 51);
    t.eq('選圖器分頁是第一層資料夾', r.pickTabs, 'crops,equips,fx,icons,items,natures,others,prefabs,props,roles,weapons');
    t.eq('單張圖開在所在資料夾並反白', JSON.stringify(r.pickImage), JSON.stringify(['roles / npcs', 'macron']));
    t.eq('sheet 直接開格子畫面', JSON.stringify(r.pickSheet), JSON.stringify(['icons / icons', true]));
    t.check('子資料夾點進去、麵包屑點回上層', r.pickNav[0].includes('rogues ▦') && r.pickNav[1] === 'roles' && r.pickNav[2].startsWith('animals,'), JSON.stringify(r.pickNav));
    t.eq('atlas 開 frame 畫面、點了選 frame、按確定才回傳', JSON.stringify(r.pickAtlas), JSON.stringify([['tabs', 'roles / npcs / hero', true, 'hero:125'], 'hero:125']));
    t.check('hover 圖顯示寬高（info 列＋tooltip）、移開清空', /^macron　\d+×\d+$/.test(r.pickHover[0]) && r.pickHover[1] === r.pickHover[0] && r.pickHover[2] === '', JSON.stringify(r.pickHover));
    t.eq('icon 小圖 hover 顯示寬高（單張圖、sheet 格子、atlas frame）', JSON.stringify(r.iconHover), '[true,true,true]');
    t.eq('點圖只換選取、取消不套用', JSON.stringify(r.pickCancel), JSON.stringify(['melanie', null]));
    t.eq('總覽表武器頁', r.table[0], r.table[1]);
    t.check('表單有畫出來', r.form);
    t.eq('畫面沒有 [object …]', r.dom[0], false);
    t.check('清單每個道具一列', r.dom[1]);
    t.eq('表單沒有多出來的文字（例如 0）', r.dom[2], false);
    t.check('左欄預設摺起來（只開選到的那組）', r.defFold);
    t.eq('點組標題展開、記在 localStorage', JSON.stringify(r.unfold), JSON.stringify([true, true, 'CAT_WEAPON']));
    t.eq('點組標題摺疊：選到的那組取消選擇、回總覽、從 localStorage 拿掉', JSON.stringify(r.fold), JSON.stringify([true, null, 'table', true, false]));
    t.eq('搜尋中全部展開', JSON.stringify(r.foldSearch), JSON.stringify([true, true]));
    t.check('清掉搜尋恢復摺疊', r.foldKeep);
    t.eq('從別處選到摺起來組裡的會展開那組並記住', JSON.stringify(r.foldOpen), JSON.stringify([true, true]));
    t.eq('Alt＋點全部摺／全部展開', JSON.stringify(r.foldAll), JSON.stringify([0, 0, true, true]));
    t.eq('點清單選取開表單', JSON.stringify(r.pick), JSON.stringify(['sword-3', 'form']));
    t.eq('再點一次取消選擇、回總覽', JSON.stringify(r.unpick), JSON.stringify([null, 'table']));

    // 「生成…」：來源 equip.sprite → drop.sprite → icon（<X>-icon 拿 X）；PNG 寫進 OPFS 的來源同資料夾，icon 欄位進草稿
    const g = await t.page.evaluate(async () => {
        const ie = window.__ie, S = ie.S, IG = ie.IG, out = {}, $ = (id) => document.getElementById(id);
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const until = async (f) => {for (let i = 0; i < 200 && !f(); i++) await sleep(20); return f();};
        localStorage.removeItem('tools.icongen');
        out.src = [IG.pickSrc('sword-bronze', 'x', IG.baseOf('a')), IG.pickSrc(undefined, undefined, IG.baseOf('ore-iron')),
            IG.baseOf('ore-iron-icon'), IG.baseOf('🔑'), IG.pickSrc(undefined, undefined, IG.baseOf('icons:224'))];
        out.names = [IG.nameOf('ore-iron'), IG.nameOf('icons:224')];

        const root = await navigator.storage.getDirectory();
        const assets = await root.getDirectoryHandle('assets');
        const tex = await assets.getDirectoryHandle('textures', {create: true});
        const wdir = await tex.getDirectoryHandle(ie.IC.pathOf('sword-bronze').split('/')[1], {create: true});
        S.sel = 'sword-1'; S.view = 'form'; ie.render();
        document.querySelector('[data-k="icon.#gen"]').click();
        await until(() => $('dlgGenIcon')?.open && !$('dlgGenIcon').querySelector('[data-k="genSave"]').disabled);
        const dlg = $('dlgGenIcon');
        out.name = dlg.querySelector('[data-k="genName"]').value;
        const a = dlg.querySelector('[data-k="gen.a"]');
        out.ph = [a.placeholder, a.value];
        a.value = '30'; a.dispatchEvent(new Event('input'));
        const size = dlg.querySelector('[data-k="gen.size"]');
        size.value = '64'; size.dispatchEvent(new Event('input'));
        out.stored = localStorage.getItem('tools.icongen');
        dlg.querySelector('[data-k="genName"]').value = 'gen-test-icon';
        dlg.querySelector('[data-k="genSave"]').click();
        await until(() => S.items['sword-1'].icon === 'gen-test-icon');
        out.icon = S.items['sword-1'].icon;
        const f = await (await wdir.getFileHandle('gen-test-icon.png').catch(() => null))?.getFile();
        const bmp = f ? await createImageBitmap(f) : {};
        out.png = [bmp.width, bmp.height];
        ie.undo();
        out.undo = S.items['sword-1'].icon;
        size.value = ''; size.dispatchEvent(new Event('input'));
        out.cleared = localStorage.getItem('tools.icongen');
        localStorage.removeItem('tools.icongen');
        return out;
    });
    t.eq('生成：來源順序／-icon 拿原圖／emoji 沒有／sheet 格子', JSON.stringify(g.src), JSON.stringify(['sword-bronze', 'ore-iron', 'ore-iron', null, 'icons:224']));
    t.eq('生成：預設檔名', JSON.stringify(g.names), JSON.stringify(['ore-iron-icon', 'icons-224-icon']));
    t.eq('生成：武器預設拿 equip.sprite', g.name, 'sword-bronze-icon');
    t.eq('生成：角度灰字 45、沒存過是空的', JSON.stringify(g.ph), JSON.stringify(['45', '']));
    t.eq('生成：記住改過的數字', g.stored, JSON.stringify({a: 30, size: 64}));
    t.eq('生成：存完填進 icon 欄位', g.icon, 'gen-test-icon');
    t.eq('生成：PNG 寫進來源資料夾、照尺寸', JSON.stringify(g.png), '[64,64]');
    t.eq('生成：undo 退回欄位', g.undo, 'sword-bronze-icon');
    t.eq('生成：清空回預設', g.cleared, JSON.stringify({a: 30}));
});
