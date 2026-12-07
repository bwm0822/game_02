// 物件能力（caps）：class（有 prefab＝prefab 的 class，沒有＝Tiled type）決定能力，Fixture 照能力掛元件、interactive 由能力決定、
// occlude＝prefab＞class＞solid；地圖上的門／床／爐子／箱子都建成 Fixture；node scripts/test/fixture.mjs
import fs from 'fs'
import {run} from './harness.mjs'
import {CAPS, capsOf, classOf, objTypes, pfParams, pfDes} from '../../src/data/caps.js'
import {attachCaps, objectWeight, loadMap, W_DOOR} from '../../src/data/navgrid.js'
import {isPortObj, typeIssue} from '../../src/data/mapcheck.js'

const presets = JSON.parse(fs.readFileSync(new URL('../../public/assets/json/fixture.json', import.meta.url), 'utf8'));

run('fixture', async t => {
    // ---- 純函式 ----
    t.eq('capsOf：class 的能力', capsOf('case', presets).join(), 'storage,lock');
    t.eq('capsOf：不認識的 class 沒能力', capsOf('nope', presets).join(), '');
    t.eq('classOf：有 prefab 照 prefab、沒寫＝fixture、沒 prefab 照 type', [classOf('door', {class: 'bed'}), classOf('door', {}), classOf('door', null)].join(), 'bed,fixture,door');
    t.check('objTypes：class＋pickup/npc/point，沒有 plant', ['door', 'fixture', 'chop', 'harvest', 'pickup', 'npc', 'point'].every(k => objTypes(presets).includes(k)) && !objTypes(presets).includes('plant'));
    t.eq('pfParams：chop 的 prefab 參數', JSON.stringify(pfParams('chop', presets)), JSON.stringify({tool: ['toolcat', undefined], hits: ['int', 1], drop: ['yield', undefined], respawn: ['int', 60]}));
    t.eq('pfParams：舊能力沒有 prefab 參數', JSON.stringify(pfParams('bed', presets)), '{}');
    t.check('pfDes：每個 prefab 參數都有說明', Object.keys(CAPS).every(c => Object.keys(CAPS[c].pf ?? {}).every(k => CAPS[c].pfDes?.[k])));
    t.check('pfDes：同名參數照 class 給各自的（chop／harvest 的 respawn）', /倒下/.test(pfDes('chop', presets).respawn) && /摘完/.test(pfDes('harvest', presets).respawn));

    // ---- 工具（navgrid／mapcheck 看能力，不看 type 字串） ----
    const pfs = {pdoor: {class: 'door'}, pport: {class: 'port'}};
    const obj = (type, props) => attachCaps({type, props}, pfs, presets);
    t.eq('路網：prefab class door＝門的權重', objectWeight(obj('fixture', {prefab: 'pdoor'})), W_DOOR);
    t.eq('路網：type door 照舊', objectWeight(obj('door', {})), W_DOOR);
    t.check('門檢查：prefab class port＋map＝門', isPortObj(obj('fixture', {prefab: 'pport', map: 'x'})) && !isPortObj(obj('fixture', {map: 'x'})));
    t.check('type 檢查：照 fixture.json', !typeIssue({type: 'bed'}, presets) && typeIssue({type: 'nope'}, presets)?.level === 'warn');
    t.check('type 檢查：type 跟 prefab class 不一樣＝警告', /class「port」/.test(typeIssue(obj('door', {prefab: 'pport'}), presets)?.msg ?? '') && !typeIssue(obj('port', {prefab: 'pport'}), presets));
    t.eq('寫了 text 不再自動有 read', obj('door', {text: 'a'}).caps.join(), 'door');
    const d = await loadMap('m_04x05/trump-inn-f2', rel => {try {return JSON.parse(fs.readFileSync(new URL(`../../public/assets/${rel}`, import.meta.url), 'utf8'));} catch {return null;}});
    t.eq('loadMap：物件都掛 caps', d.objs.find(o => o.type === 'bed')?.caps.join(), 'bed');

    await t.newGame();

    // ---- 地圖上的物件 ----
    const kinds = async (map) => {
        await t.gotoMap(map);
        return t.eval(async d => {
            const {default: Fixture} = await import('/src/items/fixture.js');
            return d.objs().filter(o => o instanceof Fixture && o.uid !== -1)
                .map(o => ({p: o.preset, caps: o.caps.join(), coms: Object.keys(o.coms).sort().join(), occ: o.occludeType, i: !!o.view?.interactive, pf: o.bb.prefab ?? null}));
        });
    };
    const OCC = await t.eval(d => d.GM.OCCLUDE);
    const f2 = await kinds('m_04x05/trump-inn-f2');
    const door = f2.find(o => o.p === 'door'), bed = f2.find(o => o.p === 'bed');
    t.eq('門：能力 door、掛 COM_Door、solid、可互動', JSON.stringify(door), JSON.stringify({p: 'door', caps: 'door', coms: 'door,view', occ: OCC.SOLID, i: true, pf: null}));
    t.eq('床：能力 bed、device', JSON.stringify(bed), JSON.stringify({p: 'bed', caps: 'bed', coms: 'bed,view', occ: OCC.DEVICE, i: true, pf: null}));
    const f1 = await kinds('m_04x05/trump-inn-f1');
    t.eq('爐子：manu', f1.find(o => o.p === 'stove')?.coms, 'manu,view');
    const h1 = await kinds('m_04x05/house-01');
    t.eq('箱子：storage＋lock', h1.find(o => o.p === 'case')?.coms, 'inv,lock,view');
    const m = await kinds('m/m_04x05');
    t.eq('井：well', m.find(o => o.p === 'well')?.coms, 'view,well');
    t.eq('門口 port：none', JSON.stringify(m.filter(o => o.p === 'port' && !o.pf).map(o => [o.coms, o.occ])[0]), JSON.stringify(['port,view', OCC.NONE]));
    t.check('純裝飾 fixture（沒 text）：沒能力、不可互動', m.some(o => o.p === 'fixture' && !o.caps && !o.i));

    // ---- prefab caps／occlude ----
    const pf = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        d.DB._prefabDB.t_capbed = {class: 'bed', zone: {x: -16, y: -32, w: 32, h: 32}, parts: [{img: 'Barrel'}]};
        d.DB._prefabDB.t_occ = {occlude: 'none', parts: [{img: 'Barrel'}]};
        const mk = (C, prefab, uid) => {const go = new C(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = prefab; go.init_prefab(); return go;};
        const a = mk(Fixture, 't_capbed', 987701);
        const b = mk(Fixture.of('bed'), 't_occ', 987702);
        const c = mk(Fixture.of('bed'), 't_capbed', 987703);
        const out = {
            a: [a.preset, a.caps.join(), !!a.coms.bed, !!a.view.interactive, a.occludeType === d.GM.OCCLUDE.DEVICE, a.hasCap('bed')],
            b: [b.preset, b.caps.length, b.occludeType === d.GM.OCCLUDE.NONE],
            c: c.occludeType === d.GM.OCCLUDE.DEVICE,
            exit: (() => {const e = new (Fixture.of('port'))(gs, p.x, p.y).init_exit({map: 'x', dest: {x: 0, y: 0}}); const r = [Object.keys(e.coms).sort().join(), !!e.view.interactive, e._gid == null]; e._remove(); return r;})(),
        };
        [a, b, c].forEach(o => o._remove());
        [987701, 987702, 987703].forEach(u => delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[u]);
        delete d.DB._prefabDB.t_capbed; delete d.DB._prefabDB.t_occ;
        return out;
    });
    t.eq('prefab class：type fixture＋class bed＝照 prefab 掛床、可互動、occlude 照 class（device）', JSON.stringify(pf.a), JSON.stringify(['bed', 'bed', true, true, true, true]));
    t.eq('prefab 沒寫 class＝fixture（type bed 不算）、occlude 照 prefab', JSON.stringify(pf.b), JSON.stringify(['fixture', 0, true]));
    t.check('occlude：prefab 沒寫＝class（bed＝device）', pf.c);
    t.eq('邊界出口：port 元件、可互動、不登記 gos', JSON.stringify(pf.exit), JSON.stringify(['port,view', true, true]));
});
