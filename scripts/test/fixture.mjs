// 物件能力（caps）：usage（有 prefab＝prefab 的 usage，沒有＝Tiled type）決定能力，Fixture 照能力掛元件、interactive 由能力決定、
// 出口（port／node 能力）踩上去、其他站佔格旁邊（stepOn）；地圖上的門／床／爐子／箱子都建成 Fixture；node scripts/test/fixture.mjs
import fs from 'fs'
import {run} from './harness.mjs'
import {CAPS, capsOf, usageOf, objTypes, pfParams, pfDes} from '../../src/data/caps.js'
import {attachCaps, objectWeight, loadMap, W_DOOR} from '../../src/data/navgrid.js'
import {isPortObj, typeIssue} from '../../src/data/mapcheck.js'

const usages = JSON.parse(fs.readFileSync(new URL('../../public/assets/json/usage.json', import.meta.url), 'utf8'));

run('fixture', async t => {
    // ---- 純函式 ----
    t.eq('capsOf：usage 的能力', capsOf('case', usages).join(), 'storage,lock');
    t.eq('capsOf：不認識的 usage 沒能力', capsOf('nope', usages).join(), '');
    t.eq('usageOf：有 prefab 照 prefab、沒寫＝deco、沒 prefab 照 type', [usageOf('door', {usage: 'bed'}), usageOf('door', {}), usageOf('door', null)].join(), 'bed,deco,door');
    t.check('objTypes：usage＋pickup/npc/point，沒有 plant', ['door', 'deco', 'chop', 'harvest', 'pickup', 'npc', 'point'].every(k => objTypes(usages).includes(k)) && !objTypes(usages).includes('plant'));
    t.eq('pfParams：chop 的 prefab 參數', JSON.stringify(pfParams('chop', usages)), JSON.stringify({tool: ['toolcat', undefined], hits: ['int', 1], drop: ['yield', undefined], respawn: ['int', 60]}));
    t.eq('pfParams：沒有 prefab 參數的能力＝空', JSON.stringify(pfParams('well', usages)), '{}');
    t.eq('pfParams：bed 的被子／睡姿在 prefab', JSON.stringify(pfParams('bed', usages)), JSON.stringify({sleepX: ['int', undefined], sleepY: ['int', undefined]}));
    t.check('pfDes：每個 prefab 參數都有說明', Object.keys(CAPS).every(c => Object.keys(CAPS[c].pf ?? {}).every(k => CAPS[c].pfDes?.[k])));
    t.check('pfDes：同名參數照 usage 給各自的（chop／harvest 的 respawn）', /倒下/.test(pfDes('chop', usages).respawn) && /摘完/.test(pfDes('harvest', usages).respawn));

    // ---- 工具（navgrid／mapcheck 看能力，不看 type 字串） ----
    const pfs = {pdoor: {usage: 'door'}, pport: {usage: 'port'}};
    const obj = (type, props) => attachCaps({type, props}, pfs, usages);
    t.eq('路網：prefab usage door＝門的權重', objectWeight(obj('deco', {prefab: 'pdoor'})), W_DOOR);
    t.eq('路網：type door 照舊', objectWeight(obj('door', {})), W_DOOR);
    t.check('門檢查：prefab usage port＋map＝門', isPortObj(obj('deco', {prefab: 'pport', map: 'x'})) && !isPortObj(obj('deco', {map: 'x'})));
    t.check('type 檢查：照 usage.json', !typeIssue({type: 'bed'}, usages) && typeIssue({type: 'nope'}, usages)?.level === 'warn');
    t.check('type 檢查：type 跟 prefab usage 不一樣＝警告', /usage「port」/.test(typeIssue(obj('door', {prefab: 'pport'}), usages)?.msg ?? '') && !typeIssue(obj('port', {prefab: 'pport'}), usages));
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
                .map(o => ({p: o.usage, caps: o.caps.join(), coms: Object.keys(o.coms).sort().join(), step: o.stepOn, i: !!o.view?.interactive, pf: o.bb.prefab ?? null}));
        });
    };
    const f2 = await kinds('m_04x05/trump-inn-f2');
    const door = f2.find(o => o.p === 'door'), bed = f2.find(o => o.p === 'bed');
    t.eq('門：能力 door、掛 COM_Door、不踩上去、可互動', JSON.stringify(door), JSON.stringify({p: 'door', caps: 'door', coms: 'door,view', step: false, i: true, pf: 'door-01'}));
    t.eq('床：能力 bed、不踩上去', JSON.stringify(bed), JSON.stringify({p: 'bed', caps: 'bed', coms: 'bed,view', step: false, i: true, pf: 'bed-01'}));
    const dr = await t.eval(async d => {
        const sleep = (ms) => new Promise(res => setTimeout(res, ms));
        const door = d.objs().find(o => o.usage === 'door'), bed = d.objs().find(o => o.usage === 'bed');
        const shown = () => door.view._parts.filter(e => e.holder?.visible).map(e => e.p.img).join();
        const out = {look0: [door.view.look, shown()]};
        door.emit(d.GM.OPEN_DOOR); await sleep(300);
        out.open = [door.view.look, shown()];
        door.emit(d.GM.CLOSE_DOOR); await sleep(300);
        out.close = [door.view.look, shown()];
        const bl = bed.coms.bed._blanket, s = bed.view._shape;
        out.bed = [bl?.list[0]?.texture.key, bl?.parentContainer === s, JSON.stringify(bed.loc)];
        // 睡下：人插在被子正下方；_sortParts 重排後還在；起來＝移出 _shape
        const u = bed.scene.add.container(0, 0);
        bed.emit(d.GM.REST, u);
        const under = () => u.parentContainer === s && s.getIndex(u) === s.getIndex(bl) - 1;
        out.rest = [under(), (bed.view._sortParts(), under())];
        bed.setEmpty();
        out.rest.push(u.parentContainer == null);
        u.destroy();
        return out;
    });
    t.eq('門 prefab：開＝look open（doors:1）、關＝close（doors:0）', JSON.stringify(dr.open) + JSON.stringify(dr.close), JSON.stringify(['open', 'doors:1']) + JSON.stringify(['close', 'doors:0']));
    t.eq('床 prefab：被子＝blanket:true 的零件（在 _shape 裡）、睡姿讀 prefab', JSON.stringify(dr.bed), JSON.stringify(['blanket_v', true, '{"x":0,"y":-43}']));
    t.eq('床：睡的人插在被子正下方、重排後還在、起來移出', JSON.stringify(dr.rest), JSON.stringify([true, true, true]));
    const f1 = await kinds('m_04x05/trump-inn-f1');
    t.eq('爐子：manu', f1.find(o => o.p === 'stove')?.coms, 'manu,view');
    const h1 = await kinds('m_04x05/house-01');
    t.eq('箱子：storage＋lock', h1.find(o => o.p === 'case')?.coms, 'inv,lock,view');
    const m = await kinds('m/m_04x05');
    t.eq('井：well', m.find(o => o.p === 'well')?.coms, 'view,well');
    t.eq('門口 port：踩上去', JSON.stringify(m.filter(o => o.p === 'port' && !o.pf).map(o => [o.coms, o.step])[0]), JSON.stringify(['port,view', true]));
    const wp = await t.eval(d => {const w = d.objs().find(o => o.usage === 'well'), g = w.posG; const ps = w.getPts(d.GM.player);
        return [w.stepOn, ps.length > 0, ps.every(p => Math.hypot(p.x - g.x, p.y - g.y) >= 32)];});
    t.eq('井：沒互動點、有格子＝站旁邊（不踩上去）', JSON.stringify(wp), JSON.stringify([false, true, true]));
    t.check('純裝飾 deco（沒 text）：沒能力、不可互動', m.some(o => o.p === 'deco' && !o.caps && !o.i));

    // ---- prefab caps ----
    const pf = await t.eval(async d => {
        const {default: Fixture} = await import('/src/items/fixture.js');
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        d.DB._prefabDB.t_capbed = {usage: 'bed', zone: {x: -16, y: -32, w: 32, h: 32}, parts: [{img: 'Barrel'}]};
        d.DB._prefabDB.t_deco = {parts: [{img: 'Barrel'}]};
        const mk = (C, prefab, uid) => {const go = new C(gs, p.x + 96, p.y); go.uid = uid; go.bb.prefab = prefab; go.init_prefab(); return go;};
        const a = mk(Fixture, 't_capbed', 987701);
        const b = mk(Fixture.of('bed'), 't_deco', 987702);
        const out = {
            a: [a.usage, a.caps.join(), !!a.coms.bed, !!a.view.interactive, a.stepOn, a.hasCap('bed')],
            b: [b.usage, b.caps.length],
            top: (() => {const u = gs.add.container(0, 0), s = a.view._shape; a.emit(d.GM.REST, u);
                const r = u.parentContainer === s && s.getIndex(u) === s.list.length - 1; a.setEmpty(); u.destroy(); return r;})(),
            exit: (() => {const e = new (Fixture.of('port'))(gs, p.x, p.y).init_exit({map: 'x', dest: {x: 0, y: 0}}); const pt = e.getPts(p); const r = [Object.keys(e.coms).sort().join(), !!e.view.interactive, e._gid == null, pt.length === 1 && pt[0].x === e.posG.x && pt[0].y === e.posG.y]; e._remove(); return r;})(),
        };
        [a, b].forEach(o => o._remove());
        [987701, 987702].forEach(u => delete d.Record.game.scenes?.[gs._data.map]?.prefab?.[u]);
        delete d.DB._prefabDB.t_capbed; delete d.DB._prefabDB.t_deco;
        return out;
    });
    t.eq('prefab usage：type deco＋usage bed＝照 prefab 掛床、可互動、不踩上去', JSON.stringify(pf.a), JSON.stringify(['bed', 'bed', true, true, false, true]));
    t.eq('prefab 沒寫 usage＝deco（type bed 不算）', JSON.stringify(pf.b), JSON.stringify(['deco', 0]));
    t.check('床沒被子：睡的人放在 _shape 最上面', pf.top);
    t.eq('邊界出口：port 元件、可互動、不登記 gos、踩上去（getPts＝自己那格）', JSON.stringify(pf.exit), JSON.stringify(['port,view', true, true, true]));
});
