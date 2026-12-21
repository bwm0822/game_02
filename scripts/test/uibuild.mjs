// ui.json 建面板（src/ui/uibuild.js）：node scripts/test/uibuild.mjs
// 加 --record：照目前程式錄面板版面快照到 scripts/test/snap/（搬面板前錄一次，搬完比對差 >1px ✘）
import {run} from './harness.mjs'
import fs from 'fs'

const SNAP = './scripts/test/snap';
const PANELS = ['inv', 'storage', 'steal', 'trade', 'confirm', 'count', 'popup', 'message', 'profile', 'observe', 'main', 'setting', 'select', 'time', 'misc', 'maplegend', 'effect', 'buttons', 'gameover', 'changescene', 'cover', 'info', 'option', 'dialog', 'craft', 'ability'];
const ARGS = {confirm: ['確定要這樣做嗎？'], count: [1, 8]};
const PUSH = {popup: '測試提示訊息', message: '第一行訊息'};
const FRESH = {setting: '/src/ui/uisetting.js', select: '/src/ui/uiselect.js'};    // 主選單建的面板：開新局後已銷毀，在 UI 場景現建一個
const record = process.argv.includes('--record');

run('uibuild', async t => {
    await t.newGame();

    for (const tag of PANELS)
    {
        const cur = await t.eval(async (d, tag, args, push, fresh) => {
            const f = fresh ? new (await import(fresh)).default(d.game.scene.getScene('UI')) : d.Ui.get(tag);
            const owner = Object.create(d.GM.player);
            owner.stopSteal = owner.stopTrade = owner.close = () => {};
            if (push) {f.push(push);}
            else if (tag === 'buttons') {f.show(d.Ui.get('main').$type('button')[5], [{text: '切換模式', onclick() {}}, {text: '存檔', onclick() {}}]);}
            else if (tag === 'info') {const b = d.Ui.get('main').$type('button')[5]; b.key = 'save'; f.show(d.UI.INFO.BTN, b);}
            else if (tag === 'dialog') {f.show(d.GM.player.scene.roles.find(r => r.getDialog && r !== d.GM.player));}
            else if (tag === 'craft') {f.show(null);}
            else if (tag === 'option') {const {EN, DIS, HIDE} = d.GM; f.show(200, 200, {talk: EN, trade: DIS, observe: EN, attack: HIDE, sell: EN, split: DIS}, null);}
            else {f.show(...(args ?? [owner]));}
            f.layout();
            const r = o => {const b = o.getBounds?.() ?? {x: o.x, y: o.y, width: o.width ?? 0, height: o.height ?? 0}; return [b.x, b.y, b.width, b.height].map(Math.round);};
            const out = [[f.constructor.name, ...r(f)]];
            for (const o of f.getAllChildren()) {out.push([o.constructor.name, ...r(o)]);}
            f.close();
            return {out, missing: f._uiMissing ?? []};
        }, tag, ARGS[tag], PUSH[tag], FRESH[tag]).then(r => {t.eq(`${tag}：need 的 id 都在 ui.json`, r.missing.join(), ''); return r.out;});
        const file = `${SNAP}/ui-${tag}.json`;
        if (record)
        {
            fs.mkdirSync(SNAP, {recursive:true});
            fs.writeFileSync(file, JSON.stringify(cur, null, 0).replace(/\],\[/g, '],\n['));
            t.ok(`${tag}：錄了 ${cur.length} 個物件`);
            continue;
        }
        if (!fs.existsSync(file)) {continue;}
        const old = JSON.parse(fs.readFileSync(file, 'utf8'));
        const diff = [];
        for (let i = 0; i < Math.max(old.length, cur.length); i++)
        {
            const a = old[i], b = cur[i];
            if (!a || !b || a[0] !== b[0] || a.slice(1).some((v, k) => Math.abs(v - b[k + 1]) > 1)) {diff.push(`#${i} ${JSON.stringify(a)} → ${JSON.stringify(b)}`);}
        }
        t.check(`${tag}：版面跟快照一樣（${old.length} 個物件）`, !diff.length, diff.slice(0, 5).join('；'));
    }
    if (record) {return;}

    const btn = await t.eval(async d => {
        const c = d.Ui.get('confirm'), n = d.Ui.get('count');
        const ok = c.show('確定？'); c.$type('button')[1].emit('pointerup');
        const no = c.show('確定？'); c.$type('button')[0].emit('pointerup');
        const cnt = n.show(3, 9); n.$type('button')[1].emit('pointerup');
        const outC = c.show('確定？'); c._con.list[0].emit('pointerdown');
        const outN = n.show(3, 9); n._con.list[0].emit('pointerdown');
        return [await ok, await no, await cnt, c.isOpen, n.isOpen, c.$type('spacer').length, await outC, await outN];
    });
    t.eq('button 的 click 呼叫面板方法（confirm／cancel／count）', JSON.stringify(btn.slice(0, 6)), '[true,false,3,false,false,1]');
    t.eq('點遮罩關掉＝回取消值（false／0）', JSON.stringify(btn.slice(6)), '[false,0]');

    const tab = await t.eval(async d => {
        const p = d.Ui.get('profile');
        p.show(d.GM.player);
        const a = [p._tab, p._page.getChildren().length];
        p._tabs.emitButtonClick('top', 1);
        const b = [p._tab, p._page.getChildren().length, p.$('stats').getChildren().length];
        const bg = p._tabs.getElement('topButtons').map(x => x._bg.fillColor);
        const back = p._tabs.getElement('background') ?? null;
        p.close();
        const fill = p._tabs.getElement('topButtons').map(x => x._bg.isFilled);
        return [...a, ...b, bg, back, d.GM.COLOR.LIGHT, fill];
    });
    t.check('profile：tabs 的 click 呼叫 onTab 換頁（stats → states）', tab[0] === 'stats' && tab[2] === 'states' && tab[1] > tab[3] && tab[3] > 0 && tab[4] > 0, JSON.stringify(tab));
    t.eq('tabs：選中的鈕＝bg 的顏色（LIGHT）、沒選中＝透明、沒有外層底', JSON.stringify([tab[5][1], tab[8], tab[6]]), JSON.stringify([tab[7], [false, true], null]));

    const mainSet = await t.eval(async d => {
        const m = d.Ui.get('main'), out = {};
        out.slots = m.$type('abslot').length;
        const inv = d.Ui.get('inv');
        if (inv.isOpen) {inv.close();}
        const was = inv.isOpen;
        m.$type('button')[0].emit('pointerup');
        out.inv = [was, inv.isOpen];
        inv.close();
        const {default: C} = await import('/src/ui/uisetting.js');
        const s = new C(d.game.scene.getScene('UI'));
        s.show();
        out.tab1 = s._tab;
        s._tabs.emitButtonClick('left', 1);
        out.tab2 = [s._tab, s._page.getChildren().length];
        s.hide(); s.destroy();
        return out;
    });
    t.eq('main：10 個技能格、🎒 按鈕 click 開背包', JSON.stringify([mainSet.slots, mainSet.inv]), '[10,[false,true]]');
    t.eq('setting：預設 main 分頁、點 other 換頁（2 個勾選）', JSON.stringify([mainSet.tab1, mainSet.tab2]), '["main",["other",2]]');

    const misc = await t.eval(async d => {
        const M = d.Ui.get('misc'), vis = id => M.$(id).visible;
        M.show(d.GM.player);
        const a = [vis('quest'), vis('map'), M._pageName];
        M._tabs.emitButtonClick('top', 1);
        const page = M.$('map'), list = M.$('mapList'), view = M.$('mapView');
        const b = [vis('quest'), vis('map'), M._pageName, Math.round(list.width), Math.round(view.right) === Math.round(page.right - 5), Math.round(page.height) === Math.round(M.$('quest').height)];
        M._quest._pos = null;
        M._tabs.pickPage('quest');
        const c = [vis('quest'), M._pageName, M.$('mapBtn').alpha];
        M.close();
        return [...a, ...b, ...c];
    });
    t.eq('misc：預設任務頁、切地圖頁只顯示地圖頁（清單 200 寬、縮圖撐滿、兩頁一樣高）、沒地點的 🗺️ 藏起來',
         JSON.stringify(misc), '[true,false,"quest",false,true,"map",200,true,true,true,"quest",0]');

    const leg = await t.eval(async d => {
        const L = d.Ui.get('maplegend');
        L.show(); L.layout();
        const x0 = L.x, w = L.$('menu').width;
        L.$('shift').emit('pointerup');
        const a = [Math.round(L.x - x0) === Math.round(w), L.$('shift')._icon.text];
        L.$('shift').emit('pointerup');
        const b = [L.x === x0, L.$('shift')._icon.text, L.$('names')._text.text.startsWith('🏷️'), L.$('names').value];
        L.close();
        return [...a, ...b];
    });
    t.eq('maplegend：收合鈕有箭頭、推出去／拉回來、勾選預設勾', JSON.stringify(leg), '[true,"◀",true,"▶",true,true]');

    const opt = await t.eval(async d => {
        const B = d.Ui.get('buttons'), hit = [];
        const anchor = d.Ui.get('main').$type('button')[5];
        B.show(anchor, [{text: '甲', onclick: () => hit.push('甲')}, {text: '乙', onclick: () => hit.push('乙')}, {text: '丙', onclick: () => hit.push('丙')}]);
        const rows = B.$('opts').getElement('items');
        const out = [rows.map(r => r._text.text).join('/'), Math.round(B.bottom) <= Math.round(anchor.getBounds().top)];
        rows[1].emit('pointerup');
        return [...out, hit.join(), B.isOpen];
    });
    t.eq('buttons：選項照順序、跳在按鈕上方、點了呼叫 onclick 並關掉', JSON.stringify(opt), '["甲/乙/丙",true,"乙",false]');

    const full = await t.eval(async d => {
        const C = d.GM.COLOR, bg = tag => {const r = d.Ui.get(tag).getElement('bg'); return [r.fillColor, r.fillAlpha];};
        const out = {gameover: bg('gameover'), changescene: bg('changescene'), cover: bg('cover'), want: [[C.BLACK, 0.5], [C.BLACK, 1], [C.DARK, 0.5]]};
        const G = d.Ui.get('gameover'), sent = [];
        G.send = (e) => sent.push(e);
        G.show();
        G.getElement('bg').emit('pointerdown');
        delete G.send;
        out.click = [sent.join(), G.isOpen];
        return out;
    });
    t.eq('全螢幕底的顏色／透明度（gameover／changescene／cover）', JSON.stringify([full.gameover, full.changescene, full.cover]), JSON.stringify(full.want));
    t.eq('gameover：點底送 restart 並關掉', JSON.stringify(full.click), '["restart",false]');

    const op = await t.eval(async d => {
        const O = d.Ui.get('option'), P = d.GM.player, cmds = [];
        const cmd = P.cmd;
        P.cmd = (c) => cmds.push(c.act);
        const {EN, DIS} = d.GM;
        O.show(100, 100, {talk: EN, ring_bell: EN, attack: DIS}, {});
        const vis = Object.entries(O._items).filter(([, b]) => b.visible).map(([k]) => k).join();
        const bell = O._items.ring_bell;
        const out = [vis, bell?._text.text, O.getChildren().at(-1) === bell];
        O._items.talk.emit('pointerdown');
        O.show(100, 100, {ring_bell: EN}, {});
        O._items.ring_bell.emit('pointerdown');
        P.cmd = cmd;
        return [...out, cmds.join(), O.isOpen];
    });
    t.eq('option：照 options 顯示、新指令照樣板 optItem 接在最後、按下＝act（talk／ring_bell）', JSON.stringify(op), '["talk,attack,ring_bell","[color=red]ring_bell[/color]",true,"talk,ring_bell",false]');

    const cf = await t.eval(async d => {
        const C = d.Ui.get('craft');
        C._onlyCan = false;
        C.show(null);
        const n = C._rows.length;
        C.$('only').emit('pointerup');
        const only = C._onlyCan;
        C.$('only').emit('pointerup');
        C.close();
        return [n > 0, only, C._onlyCan];
    });
    t.eq('craft：有配方列、☐ 只顯示能做的 click＝onOnly 切換', JSON.stringify(cf), '[true,true,false]');

    const ab = await t.eval(async d => {
        const A = d.Ui.get('ability'), trees = Object.keys(d.GM.player.abTree);
        A.show();
        const items = A._menu.getChildren(), cnt = () => A._panel.getChildren().filter(o => o.constructor.name === 'AbilityItem').length;
        const out = [items.length === trees.length, A._itemSel?.id === trees[0], cnt() === d.GM.player.abTree[trees[0]].length];
        if (items[1]) {items[1].emit('pointerup'); out.push(A._itemSel?.id === trees[1] && cnt() === d.GM.player.abTree[trees[1]].length);}
        A.close();
        return out;
    });
    t.check('ability：清單列出所有樹、預設畫第一棵、點別棵換畫', ab.every(Boolean), JSON.stringify(ab));

    const msg = await t.eval(async d => {
        const m = d.Ui.get('message');
        m.clean();
        for (let i = 1; i <= 7; i++) {m.push(`第${i}行`);}
        await new Promise(r => setTimeout(r, 4000));
        const rows = m.rows.map(o => o.text);
        m.clean();
        return [rows.join('/'), m.rows.length, m.queue.length];
    });
    t.eq('message：一行一行接、最多 5 行、clean 清空', JSON.stringify(msg), '["第3行/第4行/第5行/第6行/第7行",0,0]');
    const r = await t.eval(async d => {
        const {buildUi} = await import('/src/ui/uibuild.js');
        const scene = d.game.scene.getScene('UI');
        const {default: UiFrame} = await import('/src/ui/uiframe.js');
        const out = {};
        d.DB._uiDB.panels.__t = {
            anchor: 'right-bottom', x: -10, orientation: 'y', space: 'FRAME', bg: true,
            children: [
                {type: 'top', lab: 'bag'},
                {type: 'panel', id: 'row', orientation: 'x', bg: 'BORDER', space: {$: 'LRTB_5', item: 5}, expand: true, children: [
                    {type: 'rect', id: 'box', width: 30, height: 20},
                    {type: 'text', id: 'txt', text: '你好'},
                ]},
                {type: 'custom', id: 'cv', width: 120, height: 40},
                {type: 'list', id: 'ls', item: '__row', orientation: 'y'},
            ],
        };
        d.DB._uiDB.templates.__row = {type: 'panel', orientation: 'x', children: [{type: 'text', id: 'name'}]};
        class T extends UiFrame
        {
            static need = ['row', 'txt', 'nope'];
            constructor(s) {super(s, {ui: '__t'}); this.layout();}
        }
        const f = new T(scene);
        out.ids = ['row', 'box', 'txt', 'cv', 'ls'].map(id => !!f.$(id));
        out.txt = f.$('txt').text;
        out.top = f.getElement('top')?.constructor.name;
        out.box = [f.$('box').width, f.$('box').height];
        out.cv = [Math.round(f.$('cv').width), Math.round(f.$('cv').height)];
        out.origin = [f.originX, f.originY, Math.round(f.right), Math.round(f.bottom), d.GM.w, d.GM.h];
        f.fill('ls', ['甲', '乙', '丙'], (row, v) => row.$('name').setText(v));
        out.rows = f.$('ls').getElement('items').map(o => o.$('name').text);
        f.fill('ls', ['丁'], (row, v) => row.$('name').setText(v));
        out.rows2 = f.$('ls').getElement('items').length;
        out.missing = f._uiMissing;
        f.destroy();
        delete d.DB._uiDB.panels.__t;
        delete d.DB._uiDB.templates.__row;

        // cover 只看 ui.json：JS 傳的忽略
        d.DB._uiDB.panels.__c = {cover: {alpha: 0.5, touchClose: false}, children: []};
        d.DB._uiDB.panels.__n = {children: []};
        const mk = (id, tag) => new UiFrame(scene, {ui: id, cover: {alpha: 0.9}}, tag);
        const c = mk('__c', '__c').show(), rect = c._con?.list[0];
        rect?.emit('pointerdown');
        out.cover = [!!c._con, rect?.fillAlpha, c.isOpen];
        const n = mk('__n', '__n');
        out.noCover = !!n._con;
        d.DB._uiDB.panels.__d = {cover: true, children: []};
        const t2 = mk('__d', '__d').show();
        t2._con.list[0].emit('pointerdown');
        out.touch = [t2._con.list[0].fillAlpha, t2.isOpen];
        for (const x of [c, n, t2]) {x._con?.destroy(); x.destroy();}
        delete d.DB._uiDB.panels.__c; delete d.DB._uiDB.panels.__n; delete d.DB._uiDB.panels.__d;

        // tabSpace：左側鈕＝column [gap, 0]、leftButton＝item、leftButtonsOffset＝offset；沒寫的 key＝預設（四邊 10）
        const tabsOf = (tabSpace) => {
            d.DB._uiDB.panels.__s = {children: [{type: 'tabs', id: 'tb', side: 'left', page: 'sizer', width: 50, height: 50,
                tabs: [{text: 'a', name: 'a'}, {text: 'b', name: 'b'}], tabSpace}]};
            const f = new UiFrame(scene, {ui: '__s'}, '__s');
            f.layout();
            const tb = f.$('tb'), [b0, b1] = tb.getElement('leftButtons'), p = tb.getElement('panel');
            const o = {sp: [tb.space.left, tb.space.top, tb.space.column[0], tb.space.column[1]],
                       gap: Math.round(p.left - b0.right), item: Math.round(b1.top - b0.bottom), off: Math.round(b0.top - tb.top)};
            f.destroy();
            delete d.DB._uiDB.panels.__s;
            return o;
        };
        out.tabDef = tabsOf(undefined);
        out.tabSet = tabsOf({gap: 7, item: 3, offset: 6, left: 2});

        // tabs 的 children＝頁：建好顯示第一頁＋第一顆鈕選中、點鈕換頁再呼叫 click、pickPage(name, false) 只換顯示
        d.DB._uiDB.panels.__p = {children: [{type: 'tabs', id: 'tb', page: 'sizer', click: 'onTab', tabs: [{text: 'a', name: 'pa'}, {text: 'b', name: 'pb'}], bg: 'LIGHT', children: [
            {type: 'panel', id: 'pa', children: [{type: 'rect', id: 'ra', width: 30, height: 30}]},
            {type: 'panel', id: 'pb', children: [{type: 'rect', width: 60, height: 10}]},
        ]}]};
        const hits = [];
        class P extends UiFrame {onTab(btn) {hits.push([btn.name, this.$('pa').visible, this.$('pb').visible]);}}
        const p = new P(scene, {ui: '__p'}, '__p');
        p.layout();
        const tb = p.$('tb'), btns = tb.getElement('topButtons'), v = () => [p.$('pa').visible, p.$('pb').visible];
        out.page0 = [...v(), btns[0]._bg.isFilled, btns[1]._bg.isFilled, !!p.$('ra')];
        tb.emitButtonClick('top', 1);
        out.page1 = [...v(), JSON.stringify(hits)];
        tb.pickPage('pa', false);
        out.page2 = [...v(), hits.length, btns[0]._bg.isFilled];
        p.destroy();
        delete d.DB._uiDB.panels.__p;
        d.DB._uiDB.panels.__free = {children: [
            {type:'overlap', id:'box', width:180, height:100, children:[
                {type:'overlap', width:120, height:50, offsetX:14, offsetY:22, children:[
                    {type:'button', id:'ok', icon:'✓', text:'完成', fontSize:42, click:'accept', offsetX:7, offsetY:5, width:84, height:30},
                ]},
                {type:'button', id:'icon', icon:'✕', width:24, height:24, offsetX:150},
            ]},
        ]};
        const free = new UiFrame(scene, {ui:'__free'}, '__free');
        free.accept = button => {out.clicked = button === free.$('ok');};
        free.layout();
        const origin = free.$('box').getBounds(), ok = free.$('ok'), icon = free.$('icon');
        ok.emit('pointerup');
        out.free = [ok.left - origin.left, ok.top - origin.top, ok.width, ok.height, icon.width, icon.height].map(Math.round);
        free.destroy();
        delete d.DB._uiDB.panels.__free;
        return out;
    });
    t.eq('tabs 的頁：建好只顯示第一頁、第一顆鈕選中、id 查得到頁裡的節點', JSON.stringify(r.page0), '[true,false,true,false,true]');
    t.eq('tabs 的頁：點鈕先換頁再呼叫 click', JSON.stringify(r.page1), JSON.stringify([false, true, '[["pb",false,true]]']));
    t.eq('tabs 的頁：pickPage(name, false) 只換顯示、不呼叫 click', JSON.stringify(r.page2), '[true,false,1,true]');
    t.eq('tabSpace 沒寫＝原本的 10、鈕貼著內容頁', JSON.stringify(r.tabDef), '{"sp":[10,10,0,0],"gap":0,"item":10,"off":10}');
    t.eq('tabSpace：gap 鈕跟內容頁、item 鈕跟鈕、offset 第一顆往下、沒寫的照預設', JSON.stringify(r.tabSet), '{"sp":[2,10,7,0],"gap":7,"item":3,"off":16}');
    t.eq('cover 照 ui.json（alpha 0.5、點外面不關），JS 的忽略', JSON.stringify(r.cover), '[true,0.5,true]');
    t.eq('ui.json 沒 cover＝沒遮罩（JS 寫了也不算）', r.noCover, false);
    t.eq('cover:true＝透明、點外面關', JSON.stringify(r.touch), '[0,false]');
    t.eq('id 都查得到', JSON.stringify(r.ids), '[true,true,true,true,true]');
    t.eq('text 原文', r.txt, '你好');
    t.eq('top 是標題列', r.top, 'OverlapSizer');
    t.eq('rect 大小', JSON.stringify(r.box), '[30,20]');
    t.eq('custom 佔位大小', JSON.stringify(r.cv), '[120,40]');
    t.eq('anchor right-bottom＋x 偏移', JSON.stringify(r.origin.slice(0, 4)), JSON.stringify([1, 1, r.origin[4] - 10, r.origin[5]]));
    t.eq('list fill 照樣板建', JSON.stringify(r.rows), '["甲","乙","丙"]');
    t.eq('再 fill 清掉舊的', r.rows2, 1);
    t.eq('need 缺的 id', JSON.stringify(r.missing), '["nope"]');
    t.eq('巢狀 overlap 的座標累加，含圖示的按鈕維持大小', JSON.stringify(r.free), '[21,27,84,30,24,24]');
    t.check('巢狀 overlap 可透過 id 找到按鈕並觸發面板方法', r.clicked);
});
