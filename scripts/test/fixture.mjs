// 物件能力（caps）：Fixture 照 fixture.json 預設組合 ∪ prefab caps ∪ 實例推導（text＝read）掛元件、interactive 由能力決定、
// occlude＝prefab＞預設組合＞solid；地圖上的門／床／爐子／箱子都建成 Fixture；node scripts/test/fixture.mjs
import fs from 'fs'
import {run} from './harness.mjs'
import {capsOf, objTypes} from '../../src/data/caps.js'
import {attachCaps, objectWeight, loadMap, W_DOOR} from '../../src/data/navgrid.js'
import {isPortObj, typeIssue} from '../../src/data/mapcheck.js'

const presets = JSON.parse(fs.readFileSync(new URL('../../public/assets/json/fixture.json', import.meta.url), 'utf8'));

run('fixture', async t => {
    // ---- 純函式 ----
    t.eq('capsOf：預設組合', capsOf('case', null, {}, presets).join(), 'storage,lock');
    t.eq('capsOf：prefab caps 疊上去、去重', capsOf('case', {caps: ['bed', 'lock']}, {}, presets).join(), 'bed,storage,lock');
    t.eq('capsOf：有 text＝read（排最前）', capsOf('door', null, {text: 'a'}, presets).join(), 'read,door');
    t.eq('capsOf：不認識的 type／cap 丟掉', capsOf('nope', {caps: ['xx']}, {}, presets).join(), '');
    t.check('objTypes：預設組合＋pickup/npc/point/plant', ['door', 'fixture', 'pickup', 'npc', 'point', 'plant'].every(k => objTypes(presets).includes(k)));

    // ---- 工具（navgrid／mapcheck 看能力，不看 type 字串） ----
    const pfs = {pdoor: {caps: ['door']}, pport: {caps: ['port']}};
    const obj = (type, props) => attachCaps({type, props}, pfs, presets);
    t.eq('路網：prefab caps door＝門的權重', objectWeight(obj('fixture', {prefab: 'pdoor'})), W_DOOR);
    t.eq('路網：type door 照舊', objectWeight(obj('door', {})), W_DOOR);
    t.check('門檢查：prefab caps port＋map＝門', isPortObj(obj('fixture', {prefab: 'pport', map: 'x'})) && !isPortObj(obj('fixture', {map: 'x'})));
    t.check('type 檢查：照 fixture.json', !typeIssue({type: 'bed'}, presets) && typeIssue({type: 'nope'}, presets)?.level === 'warn');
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
        d.DB._prefabDB.t_capbed = {caps: ['bed'], zone: {x: -16, y: -32, w: 32, h: 32}, parts: [{img: 'Barrel'}]};
        d.DB._prefabDB.t_occ = {occlude: 'none', parts: [{img: 'Barrel'}]};
        const mk = (C, prefab, uid) => {const go = new C(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = prefab; go.init_prefab(); return go;};
        const a = mk(Fixture, 't_capbed', 987701);
        const b = mk(Fixture.of('bed'), 't_occ', 987702);
        const c = mk(Fixture.of('bed'), 't_capbed', 987703);
        const out = {
            a: [a.preset, a.caps.join(), !!a.coms.bed, !!a.view.interactive, a.occludeType === d.GM.OCCLUDE.SOLID, a.hasCap('bed')],
            b: b.occludeType === d.GM.OCCLUDE.NONE,
            c: c.occludeType === d.GM.OCCLUDE.DEVICE,
            exit: (() => {const e = new (Fixture.of('port'))(gs, p.x, p.y).init_exit({map: 'x', dest: {x: 0, y: 0}}); const r = [Object.keys(e.coms).sort().join(), !!e.view.interactive, e._gid == null]; e._remove(); return r;})(),
        };
        [a, b, c].forEach(o => o._remove());
        [987701, 987702, 987703].forEach(u => delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[u]);
        delete d.DB._prefabDB.t_capbed; delete d.DB._prefabDB.t_occ;
        return out;
    });
    t.eq('prefab caps：type fixture＋caps bed＝掛床、可互動、occlude 照預設組合 solid', JSON.stringify(pf.a), JSON.stringify(['fixture', 'bed', true, true, true, true]));
    t.check('occlude：prefab 蓋掉預設組合', pf.b);
    t.check('occlude：prefab 沒寫＝預設組合（bed＝device）', pf.c);
    t.eq('邊界出口：port 元件、可互動、不登記 gos', JSON.stringify(pf.exit), JSON.stringify(['port,view', true, true]));
});
