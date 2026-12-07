// 可閱讀（路標）：class 有 read（sign）才掛 COM_Read，寫了 text 不會自動能讀（可互動、左鍵 read、閱讀取代觀察）、標題 title＞prefab lab＞沒有、走到旁邊開 UiObserve；
// 另外查 langdata 的 mapTexts／extract（情境 map.<地圖名>）跟 mapcheck 的 readIssue；node scripts/test/sign.mjs
import {run} from './harness.mjs'
import {extract, mapTexts} from '../../src/data/langdata.js'
import {readIssue, isReadObj} from '../../src/data/mapcheck.js'

const MAP = 'm/m_04x05';

run('sign', async t => {
    // ---- 翻譯抽取（純函式） ----
    const tiled = {layers: [{type: 'group', layers: [{type: 'objectgroup', objects: [
        {id: 1, properties: [{name: 'prefab', value: 'sign-01'}, {name: 'text', value: '往北：鐵匠鋪'}, {name: 'title', value: '村口告示'}]},
        {id: 2, properties: [{name: 'prefab', value: 'sign-01'}]},
    ]}]}]};
    t.eq('mapTexts：群組圖層裡的 text／title', JSON.stringify(mapTexts(tiled)), JSON.stringify(['往北：鐵匠鋪', '村口告示']));
    const ents = extract({local: {}, item: {}, role: {}, ability: {}, prefab: {}, dialog: {}, story: {nodes: {}, storylets: [], threads: {}}, maps: {[MAP]: tiled}});
    t.eq('extract：情境 map.<地圖名>', JSON.stringify(ents), JSON.stringify([{ctx: `map.${MAP}`, src: '往北：鐵匠鋪'}, {ctx: `map.${MAP}`, src: '村口告示'}]));

    // ---- 地圖檢查 ----
    const pfs = {'sign-01': {class: 'sign', zone: {x: 0, y: 0, w: 1, h: 1}}, nozone: {class: 'sign'}, deco: {zone: {x: 0, y: 0, w: 1, h: 1}}};
    t.check('isReadObj：寫了 text 才算', isReadObj({props: {text: 'a'}}) && !isReadObj({props: {text: ''}}) && !isReadObj({props: {}}));
    const presets = {fixture: {caps: []}, door: {caps: ['door']}, sign: {caps: ['read']}};
    t.eq('readIssue：prefab class sign＋有 zone＝沒問題（type 不算）', readIssue({type: 'fixture', props: {text: 'a', prefab: 'sign-01'}}, pfs, presets), null);
    t.eq('readIssue：type sign（沒 prefab）＝沒問題', readIssue({type: 'sign', props: {text: 'a'}}, pfs, presets), null);
    t.check('readIssue：門沒有 read＝警告讀不到', readIssue({type: 'door', props: {text: 'a'}}, pfs, presets)?.level === 'warn');
    t.check('readIssue：prefab 沒寫 class＝fixture＝警告', readIssue({type: 'sign', props: {text: 'a', prefab: 'deco'}}, pfs, presets)?.level === 'warn');
    t.check('readIssue：不是 Fixture＝警告讀不到', readIssue({type: 'npc', props: {text: 'a'}}, pfs, presets)?.level === 'warn');
    t.check('readIssue：prefab 沒 zone＝警告點不到', /zone/.test(readIssue({type: 'fixture', props: {text: 'a', prefab: 'nozone'}}, pfs, presets)?.msg ?? ''));

    // ---- 遊戲 ----
    await t.newGame();
    await t.gotoMap(MAP);

    const a = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        const mk = (bb, prefab = 'sign-01') => {const go = new Fixture(gs, p.x + 64, p.y); Object.assign(go.bb, {prefab}, bb); go.init_prefab(); return go;};
        const s1 = mk({text: '往北：鐵匠鋪'}), s2 = mk({text: '歡迎', title: '村口告示'}), s0 = mk({text: '寫了也不能讀'}, 'chair');
        window.__sg = {s1, s2, s0};
        return {
            acts: Object.keys(s1.acts).sort().join(','), act: s1.act, inter: s1.view.interactive,
            r1: s1.readable, r2: s2.readable,
            acts0: Object.keys(s0.acts).sort().join(','), inter0: s0.view.interactive, read0: s0.readable,
            cursor: d.GM.ICON.READ,
        };
    });
    t.eq('有 text：右鍵只有「閱讀」（取代觀察）', a.acts, 'read');
    t.eq('有 text：左鍵＝read', a.act, 'read');
    t.eq('有 text：可互動', a.inter, true);
    t.eq('標題沒寫 title＝prefab lab', JSON.stringify(a.r1), JSON.stringify({title: '路標', text: '往北：鐵匠鋪'}));
    t.eq('Tiled title 蓋掉 lab', JSON.stringify(a.r2), JSON.stringify({title: '村口告示', text: '歡迎'}));
    t.eq('class 沒有 read（椅子）寫了 text：照舊有 lab 的「觀察」、沒有閱讀', a.acts0, 'observe');
    t.eq('class 沒有 read：不可互動', a.inter0, false);
    t.eq('class 沒有 read：沒有 readable', a.read0, undefined);
    t.eq('游標 👁', a.cursor, 'cursors:78');

    // 走到旁邊（interact＝COM_Cmd 抵達後那一步）→ 開 UiObserve
    const b = await t.eval(async d => {
        const ui = d.Ui.get(d.UI.TAG.OBSERVE);
        ui.close();
        await d.GM.player.interact(window.__sg.s1, 'read');
        const open = ui.visible && ui.owner === window.__sg.s1;
        ui.close();
        return {open};
    });
    t.check('閱讀：開 UiObserve 顯示這塊路牌', b.open);

    // 沒有 lab、沒有 title：不顯示標題
    const c = await t.eval(d => {
        const {s1} = window.__sg;
        const lab = d.DB._prefabDB['sign-01'].lab;
        delete d.DB._prefabDB['sign-01'].lab;
        Object.defineProperty(s1, 'label', {get: () => undefined, configurable: true});
        const r = s1.readable;
        d.DB._prefabDB['sign-01'].lab = lab;
        return r;
    });
    t.eq('都沒寫：標題空的', c.title, '');
});
