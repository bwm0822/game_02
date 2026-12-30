import {h, ask, status, showWarn} from '../common/dom.js';
import {str, isObj, getAt, replaceRaw, parseNum} from '../common/obj.js';
import {createDoc} from '../common/doc.js';
import {fieldInput, createForm} from '../common/form.js';
import {createViews, renderDatalists} from '../common/views.js';
import * as IC from '../common/icons.js';
import * as SH from '../common/shell.js';
import '../common/combo.js';
import '../common/splitter.js';
import * as SC from './schema.js';
import {previewEl, PV} from './preview.js';

// fx 的 id 是效果 id 或技能的 zoneFx，改名只列出 ability／item 的引用（doc.js 掃 assets），不跟著改
const D = createDoc({
    file: 'fx.json', noun: '特效',
    external: '可能是手動改的。',
    draw, validateAll: () => validateAll(), onNew: () => askNew(),
    innerRefs: () => [], renameRefs: () => {},
    onSaved: (file) => {if (['ability.json', 'item.json', 'role.json', 'part.json', 'particle.json', 'prefab.json'].includes(file)) loadRefs().then(render);},
});
const {S, render, commit, set} = D;
S.refs = {};    // 效果 id → [{tab: 'ability'|'item', id, type}]，type:'action' 是瞬間效果不播特效，不收
S.ext = {roles: {}, items: {}, abilities: {}, parts: {}, particles: {}};     // 預覽用的唯讀參考資料
const F = createForm(D);
const V = createViews(D, {icon: id => S.data[id]?.img, lab: id => labOf(id), warns: id => validate(id)});

const refsOf = (id) => S.refs[id] ?? [];
const isZone = (id) => refsOf(id).some(r => r.type === 'zone');
const TYPE_NAMES = {zone: '區域', windup: '蓄力'};
const missing = () => Object.keys(S.refs).filter(id => !S.data[id]);
const isUnused = (id) => !refsOf(id).length;
const labOf = (id) => S.data[id] ? [...new Set(refsOf(id).map(r => TYPE_NAMES[r.type] ?? r.type))].join(' ') : '缺特效';

// ---------- 檢查 ----------
function validate(id)
{
    const fx = S.data[id], out = [];
    if (!fx) return out;
    if (!fx.img) {if (!fx.particle && !fx.tickParticle && !fx.zone?.vortex) out.push('沒有圖 img（也沒有粒子，什麼都看不到）');}
    else {const e = IC.check(fx.img); if (e) out.push(`img：${e}`);}
    for (const k of Object.keys(SC.PARTICLES))
        if (fx[k] !== undefined && !S.ext.particles[fx[k]]) out.push(`${k} 在 particle.json 沒有：${fx[k]}（到粒子分頁建立）`);
    if (fx.zone?.fire && (fx.cell || fx.idle || fx.tick || fx.end)) out.push('有 zone.fire，cell／idle／tick／end 不會用到');
    if (!fx.img && (fx.spawn || fx.idle || fx.tick || fx.end)) out.push('沒有 img，spawn／idle／tick／end 不會播');
    const cell = fx.cell;
    if (cell !== undefined && !isObj(cell)) out.push('cell 應該是物件');
    else if (cell)
        for (const [k, v] of Object.entries(cell))
        {
            const def = SC.CELL[k];
            if (!def) continue;
            if (def.type === 'num' && typeof v !== 'number') out.push(`cell.${k} 不是數字：${str(v)}`);
            if (def.type === 'range' && typeof v !== 'number' && !(Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number')))
                out.push(`cell.${k} 要是數字或 [min, max]：${str(v)}`);
            if (def.type === 'enum' && !def.options.includes(v)) out.push(`cell.${k} 不認識的值：${v}`);
            if (def.type === 'bool' && typeof v !== 'boolean') out.push(`cell.${k} 應該是 true/false`);
            if (def.type === 'flip' && v !== true && v !== false && v !== 'random') out.push(`cell.${k} 要是 true／false／"random"`);
        }
    for (const {k} of SC.STAGES)
    {
        const tw = fx[k];
        if (tw === undefined) continue;
        if (!isObj(tw)) {out.push(`${k} 應該是物件（Phaser tween 設定）`); continue;}
        for (const t of ['duration', 'delay', 'repeat', 'randDelay']) if (tw[t] !== undefined && typeof tw[t] !== 'number') out.push(`${k}.${t} 不是數字：${str(tw[t])}`);
        if (tw.ease !== undefined && !SC.EASES.includes(tw.ease)) out.push(`${k}.ease 不認識的曲線：${tw.ease}`);
        if (tw.repeat === -1 && k !== 'idle' && k !== 'body') out.push(`${k} 無限重複，${k === 'end' ? '特效不會消失' : '會一直播'}`);
    }
    const zone = isZone(id);
    if (zone && refsOf(id).some(r => r.type !== 'zone')) out.push('同時被當成區域特效（zoneFx）跟效果特效（effects 的 id），兩邊會長得一樣');
    if (zone && cell?.flash) out.push('區域特效不支援閃一下');
    if (zone && fx.body) out.push('區域特效沒有身體可以套 body');
    if (fx.zone !== undefined && !isObj(fx.zone)) out.push('zone 應該是物件');
    else if (fx.zone)
    {
        const z = fx.zone;
        if (!zone && refsOf(id).length) out.push('zone 只有區域特效會用');
        for (const [k, d] of Object.entries(SC.ZONE))
            if (z[k] !== undefined && typeof z[k] !== (d.type === 'bool' ? 'boolean' : 'number')) out.push(`zone.${k} 型別不對：${str(z[k])}`);
        if (typeof z.fade === 'number' && (z.fade < 0 || z.fade > 1)) out.push(`zone.fade 要在 0～1：${z.fade}`);
        if (z.particle !== undefined && !S.ext.particles[z.particle]) out.push(`zone.particle 在 particle.json 沒有：${z.particle}（到粒子分頁建立）`);
        if (z.vortex !== undefined && !isObj(z.vortex)) out.push('zone.vortex 應該是物件');
        else if (z.vortex)
        {
            const e = IC.check(z.vortex.img && `${z.vortex.img}:0`);
            if (e) out.push(`zone.vortex.img 要是 spritesheet：${e}`);
            const m = z.vortex.fogImg && IC.check(z.vortex.fogImg);
            if (m) out.push(`zone.vortex.fogImg：${m}`);
            for (const k of Object.keys(SC.VORTEX)) if (z.vortex[k] !== undefined && typeof z.vortex[k] !== 'number') out.push(`zone.vortex.${k} 不是數字：${str(z.vortex[k])}`);
        }
        if (z.fire !== undefined && !isObj(z.fire)) out.push('zone.fire 應該是物件');
        else if (z.fire)
        {
            for (const [k, d] of Object.entries(SC.FIRE)) if (d.type === 'num' && z.fire[k] !== undefined && !(z.fire[k] > 0)) out.push(`zone.fire.${k} 要是大於 0 的數字：${str(z.fire[k])}`);
            const c = z.fire.colors;
            if (c !== undefined && !(Array.isArray(c) && c.length === 5 && c.every(x => /^#[0-9a-f]{6}$/i.test(x)))) out.push(`zone.fire.colors 要是 5 個 #rrggbb：${str(c)}`);
            if (z.fire.particle !== undefined && !S.ext.particles[z.fire.particle]) out.push(`zone.fire.particle 在 particle.json 沒有：${z.fire.particle}（到粒子分頁建立）`);
        }
        if (z.mark !== undefined && !isObj(z.mark)) out.push('zone.mark 應該是物件');
        else if (z.mark) for (const k of ['img', 'glow']) {const e = z.mark[k] && IC.check(z.mark[k]); if (e) out.push(`zone.mark.${k}：${e}`);}
        if (z.sfx !== undefined && !isObj(z.sfx)) out.push('zone.sfx 應該是物件');
        else if (z.sfx?.vol !== undefined && !(z.sfx.vol >= 0 && z.sfx.vol <= 1)) out.push(`zone.sfx.vol 要在 0～1：${str(z.sfx.vol)}`);
        if (z.light !== undefined && !isObj(z.light)) out.push('zone.light 應該是物件');
        else if (z.light)
        {
            for (const k of ['r', 'i', 'n']) if (z.light[k] !== undefined && typeof z.light[k] !== 'number') out.push(`zone.light.${k} 不是數字：${str(z.light[k])}`);
            if (z.light.color !== undefined && !/^#[0-9a-f]{6}$/i.test(z.light.color)) out.push(`zone.light.color 要是 #rrggbb：${str(z.light.color)}`);
        }
    }
    if (fx.ice !== undefined && !isObj(fx.ice)) out.push('ice 應該是物件');
    else if (fx.ice)
    {
        for (const [k, d] of Object.entries(SC.ICE))
        {
            const v = fx.ice[k];
            if (d.type === 'num') {if (v !== undefined && typeof v !== 'number') out.push(`ice.${k} 不是數字：${str(v)}`);}
            else if (d.sheet || k === 'ring') {const e = IC.check(v && (d.sheet ? `${v}:0` : v)); if (e || !v) out.push(`ice.${k}${d.sheet ? ' 要是 spritesheet' : ''}：${e || '沒有填'}`);}
        }
        if (typeof fx.ice.alpha === 'number' && (fx.ice.alpha < 0 || fx.ice.alpha > 1)) out.push(`ice.alpha 要在 0～1：${fx.ice.alpha}`);
        if (fx.ice.tint !== undefined && !/^#[0-9a-f]{6}$/i.test(fx.ice.tint)) out.push(`ice.tint 要是 #rrggbb：${str(fx.ice.tint)}`);
        if (fx.ice.particle !== undefined && !S.ext.particles[fx.ice.particle]) out.push(`ice.particle 在 particle.json 沒有：${fx.ice.particle}（到粒子分頁建立）`);
        if (zone) out.push('區域特效不支援 ice');
        const dead = ['spawn', 'idle', 'tick', 'end'].filter(k => fx[k]);
        if (dead.length) out.push(`有 ice，${dead.join('／')} 不會播`);
        if (cell?.flash) out.push('ice 不支援閃一下');
    }
    if (cell?.flash && fx.idle) out.push('閃一下的特效不會播 idle');
    if (cell?.flash && fx.body) out.push('閃一下的特效不會套 body');
    if (isObj(fx.body))
    {
        const other = Object.keys(fx.body).filter(k => !/^(angle|duration|ease|yoyo|repeat|delay|hold|repeatDelay)$/.test(k));
        if (other.length) out.push(`body 只支援 angle，其他屬性會亂動角色：${other.join(', ')}`);
    }
    return out;
}

const validateAll = () => Object.keys(S.data).flatMap(id => validate(id).map(w => `${id}：${w}`));

// ---------- 新增 ----------
function add(id)
{
    const err = D.idError(id);
    if (err) return showWarn(err);
    commit(() => {S.data[id] = SC.template(); S.sel = id;});
}

async function askNew(def = '')
{
    const id = h('input', {size: 24, value: def, dataset: {combo: 'dl-missing'}});
    const p = ask('新特效', [h('div', {class: 'fields'}, h('span', {class: 'k'}, 'id'), id),
        h('div', {class: 'hint'}, 'id 要跟效果（ability／item 的 effects）的 id 一樣；下拉是還沒有特效的效果')], [['ok', '新增'], ['cancel', '取消']]);
    id.focus();
    if (await p === 'ok') add(id.value.trim());
}

// ---------- 表單 ----------
function cellInput(id, k, def, v)
{
    const put = (val) => set(id, ['cell', k], val);
    const data = {k: `cell.${k}`};
    if (def.type === 'range')
        return h('input', {dataset: data, value: Array.isArray(v) ? v.join(', ') : v ?? '', onchange: e => {
            const a = e.target.value.split(',').map(s => parseNum(s)).filter(n => n !== undefined);
            put(a.length === 0 ? undefined : a.length === 1 ? a[0] : a.slice(0, 2));
        }});
    if (def.type === 'flip')
    {
        const cur = v === 'random' ? 'random' : v ? 'true' : '';
        return h('select', {dataset: data, onchange: e => put({'': undefined, true: true, random: 'random'}[e.target.value])},
            [['', '不翻'], ['true', '翻面'], ['random', '隨機']].map(([o, n]) => h('option', {value: o, selected: o === cur}, n)));
    }
    return fieldInput(def, v, put, `cell.${k}`);
}

function cellBox(id, fx)
{
    const c = isObj(fx.cell) ? fx.cell : {};
    const known = (k) => !!SC.CELL[k];
    const open = S.open.cell ??= true;
    return h('div', {class: 'box'},
        F.boxBar('cell', open, true, h('span', {title: 'cell'}, '格子'),
            h('span', {class: 'dim'}, Object.entries(c).map(([a, x]) => `${a}:${str(x)}`).join('  '))),
        open && h('div', {class: 'fields'},
            Object.entries(SC.CELL).filter(([, d]) => SC.forKind(d, isZone(id))).map(([k, d]) => [
                h('span', {class: 'k' + (c[k] === undefined ? ' unset' : ''), title: `cell.${k}`}, d.label),
                h('span', {class: 'iconField'}, cellInput(id, k, d, c[k]), d.hint && h('span', {class: 'dim'}, d.hint)),
            ]),
            h('span', {class: 'k unset'}, '其他'),
            F.rawArea(c, known, raw => commit(() => {S.data[id].cell ??= {}; replaceRaw(S.data[id].cell, known, raw); if (!Object.keys(S.data[id].cell).length) delete S.data[id].cell;}), 'cell.#raw')));
}

// 整片設定（zone）；清空的 key 刪掉，light／zone 變空也刪
function zoneBox(id, fx)
{
    const z = isObj(fx.zone) ? fx.zone : {}, l = isObj(z.light) ? z.light : {}, vx = isObj(z.vortex) ? z.vortex : null, sx = isObj(z.sfx) ? z.sfx : {};
    const fr = isObj(z.fire) ? z.fire : null, mk = isObj(z.mark) ? z.mark : {};
    const known = (k) => k in SC.ZONE || k === 'particle' || k === 'light' || k === 'vortex' || k === 'sfx' || k === 'fire' || k === 'mark';
    const open = S.open.zone ??= true;
    const put = (path, v) => commit(() => {
        const f = S.data[id], t = f.zone ??= {}, o = path.length > 1 ? t[path[0]] ??= {} : t, k = path.at(-1);
        if (v === undefined || v === '' || v === false) delete o[k]; else o[k] = v;
        for (const g of ['light', 'sfx', 'mark']) if (t[g] && !Object.keys(t[g]).length) delete t[g];
        if (!Object.keys(t).length) delete f.zone;
    });
    const row = (path, d, v) => [
        h('span', {class: 'k' + (v === undefined ? ' unset' : ''), title: `zone.${path.join('.')}`}, d.label),
        h('span', {class: 'iconField'}, fieldInput(d, v, x => put(path, x), `zone.${path.join('.')}`), h('span', {class: 'dim'}, d.hint)),
    ];
    return h('div', {class: 'box'},
        F.boxBar('zone', open, true, h('span', {title: 'zone'}, '整片'),
            h('span', {class: 'dim'}, Object.entries(z).map(([a, x]) => `${a}:${str(x)}`).join('  '))),
        open && h('div', {class: 'fields'},
            Object.entries(SC.ZONE).map(([k, d]) => row([k], d, z[k])),
            h('span', {class: 'k' + (z.particle === undefined ? ' unset' : ''), title: 'zone.particle'}, '出場粒子'),
            h('span', {class: 'iconField'},
                h('input', {size: 16, dataset: {k: 'zone.particle', combo: 'dl-particles'}, value: z.particle ?? '', onchange: e => put(['particle'], e.target.value.trim())}),
                z.particle && h('a', {class: 'go', title: '跳到粒子分頁', onclick: () => SH.gotoTab('particle', [z.particle])}, '↗'),
                h('span', {class: 'dim'}, '出場時在中心噴一次')),
            vx && [
                h('span', {class: 'k', title: 'zone.vortex.img'}, '漩渦的圖'),
                h('span', {class: 'iconField'},
                    h('input', {size: 16, dataset: {k: 'zone.vortex.img'}, value: vx.img ?? '', onchange: e => put(['vortex', 'img'], e.target.value.trim())}),
                    h('span', {class: 'dim'}, 'spritesheet 的 key，格子順序：小雪點、大雪點、雪煙、雪煙')),
                h('span', {class: 'k' + (vx.fogImg === undefined ? ' unset' : ''), title: 'zone.vortex.fogImg'}, '霧團的圖'),
                h('span', {class: 'iconField'},
                    h('input', {size: 16, dataset: {k: 'zone.vortex.fogImg'}, value: vx.fogImg ?? '', onchange: e => put(['vortex', 'fogImg'], e.target.value.trim())}),
                    h('span', {class: 'dim'}, '單張圖的 key，沒填＝沒有霧')),
                Object.entries(SC.VORTEX).map(([k, d]) => row(['vortex', k], d, vx[k])),
            ],
            fr && Object.entries(SC.FIRE).map(([k, d]) => {
                if (d.type === 'num') return row(['fire', k], d, fr[k]);
                const data = {k: `zone.fire.${k}`}, part = d.type === 'particle';
                return [
                    h('span', {class: 'k' + (fr[k] === undefined ? ' unset' : ''), title: data.k}, d.label),
                    h('span', {class: 'iconField'},
                        part ? h('input', {size: 16, dataset: {...data, combo: 'dl-particles'}, value: fr[k] ?? '', onchange: e => put(['fire', k], e.target.value.trim())})
                             : h('input', {size: 40, dataset: data, value: Array.isArray(fr[k]) ? fr[k].join(', ') : fr[k] ?? '', onchange: e => {const a = e.target.value.split(',').map(x => x.trim()).filter(Boolean); put(['fire', k], a.length ? a : undefined);}}),
                        part && fr[k] && h('a', {class: 'go', title: '跳到粒子分頁', onclick: () => SH.gotoTab('particle', [fr[k]])}, '↗'),
                        h('span', {class: 'dim'}, d.hint)),
                ];
            }),
            Object.entries(SC.ZLIGHT).map(([k, d]) => row(['light', k], d, l[k])),
            Object.entries(SC.ZSFX).map(([k, d]) => row(['sfx', k], d, sx[k])),
            Object.entries(SC.ZMARK).map(([k, d]) => row(['mark', k], d, mk[k])),
            h('span', {class: 'k unset'}, '其他'),
            F.rawArea(z, known, raw => commit(() => {S.data[id].zone ??= {}; replaceRaw(S.data[id].zone, known, raw); if (!Object.keys(S.data[id].zone).length) delete S.data[id].zone;}), 'zone.#raw')));
}

// 冰封（ice）：有寫才出現
function iceBox(id, fx)
{
    const v = isObj(fx.ice) ? fx.ice : {}, open = S.open.ice ??= true, known = (k) => k in SC.ICE;
    return h('div', {class: 'box'},
        F.boxBar('ice', open, true, h('span', {title: 'ice'}, '冰封'), h('span', {class: 'dim'}, '冰柱前後包住角色，大小照角色算；圖只當清單的圖示')),
        open && h('div', {class: 'fields'},
            Object.entries(SC.ICE).map(([k, d]) => [
                h('span', {class: 'k' + (v[k] === undefined ? ' unset' : ''), title: `ice.${k}`}, d.label),
                h('span', {class: 'iconField'},
                    k === 'particle' ? h('input', {size: 16, dataset: {k: 'ice.particle', combo: 'dl-particles'}, value: v.particle ?? '', onchange: e => set(id, ['ice', k], e.target.value.trim() || undefined)})
                                     : fieldInput(d, v[k], x => set(id, ['ice', k], x === '' ? undefined : x), `ice.${k}`),
                    k === 'particle' && v.particle && h('a', {class: 'go', title: '跳到粒子分頁', onclick: () => SH.gotoTab('particle', [v.particle])}, '↗'),
                    h('span', {class: 'dim'}, d.hint)),
            ]),
            h('span', {class: 'k unset'}, '其他'),
            F.rawArea(v, known, raw => commit(() => replaceRaw(S.data[id].ice, known, raw)), 'ice.#raw')));
}

// ---------- 表單：tween ----------
// 換 key 名稱、位置不變
function renameKey(obj, from, to)
{
    const e = Object.entries(obj).map(([k, v]) => [k === from ? to : k, v]);
    for (const k of Object.keys(obj)) delete obj[k];
    Object.assign(obj, Object.fromEntries(e));
}

function convertVal(v, mode)
{
    const m = SC.valMode(v), n = m === 'num' ? v : m === 'ft' ? v.to : 0;
    return {num: n, rel: '+=0', ft: {from: n, to: n}}[mode];
}

function propVal(id, k, p, v)
{
    const put = (val) => set(id, [k, p], val), dk = `${k}.${p}`, mode = SC.valMode(v);
    const num = (val, key, f) => h('input', {class: 'num', dataset: {k: key}, value: val ?? '', onchange: e => f(parseNum(e.target.value))});
    const modes = [['num', '數值'], ['rel', '相對'], ['ft', '從→到'], ...mode === 'raw' ? [['raw', 'JSON']] : []];
    const sel = h('select', {dataset: {k: `${dk}#mode`}, onchange: e => put(convertVal(v, e.target.value))},
        modes.map(([m, n]) => h('option', {value: m, selected: m === mode}, n)));
    if (mode === 'num') return [sel, num(v, dk, n => put(n ?? 0))];
    if (mode === 'rel')
    {
        const [sign, n] = [v.slice(0, 2), v.slice(2)];
        return [sel,
            h('select', {dataset: {k: `${dk}#sign`}, onchange: e => put(`${e.target.value}${n}`)}, ['+=', '-='].map(s => h('option', {value: s, selected: s === sign}, s))),
            num(n, dk, x => put(`${sign}${x ?? 0}`))];
    }
    if (mode === 'ft')
        return [sel,
            num(v.from, `${dk}.from`, x => put(x === undefined ? {to: v.to} : {from: x, to: v.to})), h('span', {class: 'dim'}, '→'),
            num(v.to, `${dk}.to`, x => put({...v, to: x ?? 0}))];
    return [sel, h('input', {size: 30, dataset: {k: dk}, value: str(v), onchange: e => {
        try {put(JSON.parse(e.target.value));} catch {showWarn(`${dk} 不是合法的 JSON`); render();}
    }})];
}

function propRow(id, k, p, v, used)
{
    return h('div', {class: 'prop'},
        h('select', {dataset: {k: `${k}.${p}#name`}, onchange: e => commit(() => renameKey(S.data[id][k], p, e.target.value))},
            SC.propsOf(k).map(o => h('option', {value: o, selected: o === p, disabled: o !== p && used.includes(o)}, o))),
        propVal(id, k, p, v),
        h('button', {type: 'button', title: '移除', onclick: () => set(id, [k, p], undefined)}, '×'));
}

function timeInput(id, k, t, v)
{
    const def = SC.TIME[t], put = (val) => set(id, [k, t], val), dk = `${k}.${t}`;
    if (def.type === 'ease') return h('input', {size: 12, dataset: {k: dk, combo: 'dl-eases'}, value: v ?? '', onchange: e => put(e.target.value.trim() || undefined)});
    return fieldInput(def, v, put, dk);
}

function tweenForm(id, k, v)
{
    const time = SC.timeKeys(k, isZone(id)), props = SC.propsOf(k);
    const known = (key) => time.includes(key) || props.includes(key);
    const used = Object.keys(v).filter(p => props.includes(p));
    const rest = props.filter(p => !used.includes(p));
    const unknown = Object.keys(v).some(key => !known(key));
    return h('div', {class: 'tw'},
        h('div', {class: 'sub'}, time.map(t => h('label', {title: t}, SC.TIME[t].label, timeInput(id, k, t, v[t]),
            SC.TIME[t].hint && h('span', {class: 'dim'}, SC.TIME[t].hint)))),
        h('div', {class: 'props'},
            used.map(p => propRow(id, k, p, v[p], used)),
            rest.length > 0 && h('select', {dataset: {k: `${k}.#add`}, onchange: e => set(id, [k, e.target.value], SC.PROPS[e.target.value])},
                h('option', {value: ''}, '＋ 加屬性'), rest.map(p => h('option', {value: p}, p)))),
        h('details', {open: unknown}, h('summary', {class: 'dim'}, '其他（JSON）'),
            F.rawArea(v, known, raw => commit(() => replaceRaw(S.data[id][k], known, raw)), `${k}.#raw`)));
}

const BODY_DEF = {angle: {from: -3, to: 3}, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.InOut'};

function stageBox(id, fx, {k, label, hint})
{
    const v = fx[k], open = v !== undefined && (S.open[k] ??= true), json = !!S.open[`${k}#json`];
    const sum = isObj(v) ? Object.entries(v).filter(([, x]) => typeof x !== 'object').map(([a, x]) => `${a}:${x}`).join('  ') : '';
    return h('div', {class: 'box'},
        F.boxBar(k, open, v !== undefined, h('span', {title: k}, label), h('span', {class: 'hint'}, hint),
            h('span', {class: 'grow'}), !open && h('span', {class: 'dim'}, sum),
            open && h('button', {type: 'button', class: json ? 'on' : '', title: '整段用 JSON 改', onclick: () => {S.open[`${k}#json`] = !json; render();}}, 'JSON'),
            v === undefined ? h('button', {type: 'button', onclick: () => {S.open[k] = true; set(id, [k], k === 'body' ? structuredClone(BODY_DEF) : {duration: 200});}}, '建立')
                            : h('button', {type: 'button', onclick: () => set(id, [k], undefined)}, '移除')),
        open && (json || !isObj(v)
            ? F.rawArea(v, () => false, raw => set(id, [k], isObj(raw) && Object.keys(raw).length ? raw : undefined), `${k}.#json`)
            : tweenForm(id, k, v)));
}

function otherBox(id, fx)
{
    const known = (k) => SC.TOP.has(k);
    const raw = Object.fromEntries(Object.entries(fx).filter(([k]) => !known(k)));
    const n = Object.keys(raw).length;
    if (!n) return null;
    const open = F.isOpen('#raw', raw);
    return h('div', {class: 'box'},
        F.boxBar('#raw', open, true, '其他欄位', h('span', {class: 'dim'}, `（${n}）遊戲沒在讀的 key`)),
        open && F.rawArea(fx, known, raw => commit(() => replaceRaw(S.data[id], known, raw)), '#raw'));
}

function refsEl(id)
{
    const refs = refsOf(id);
    return h('div', {class: 'refs'}, h('span', null, '用到的：'),
        refs.length ? refs.map(r => {
            const tab = {ability: '能力', item: '道具', role: '角色', scene: '場景'}[r.tab], kind = r.type === 'zone' ? '技能的 zoneFx' : r.type === 'prefab' ? 'prefab 的 png 零件' : r.type === 'windup' ? '重招蓄力中' : `effects 的 type: ${r.type}`;
            return h('a', {class: 'go', title: `跳到${tab}分頁（${kind}）`, onclick: () => SH.gotoTab(r.tab, [r.id])}, `${r.type === 'prefab' ? 'prefab' : tab} ${r.id} ↗`);
        })
                    : h('span', {class: 'dim'}, '（沒有效果用這個 id，遊戲不會播）'));
}

function renderForm()
{
    const id = S.sel, fx = S.data[id];
    const view = document.getElementById('view');
    if (!fx && id && S.refs[id])
        return view.replaceChildren(h('div', {class: 'head'}, h('span', {class: 'bigid'}, id), h('span', {class: 'dim'}, '缺特效：遊戲裡這個效果不會顯示')),
            refsEl(id), h('button', {type: 'button', onclick: () => add(id)}, '用範本建立'));
    if (!fx) return view.replaceChildren(h('div', {class: 'dim'}, S.assets ? '（沒有選特效）' : '先在上方選擇專案資料夾'));
    const warns = validate(id);
    view.replaceChildren(h('div', {class: 'split'},
        h('div', {class: 'form'},
            h('div', {class: 'head'},
                IC.iconEl(fx.img, 48),
                h('span', {class: 'bigid'}, id),
                D.dirty(id) && h('span', {class: 'dirty'}, '●'),
                h('span', {class: 'grow'}),
                h('button', {type: 'button', onclick: () => D.askRename(id)}, '改名…'),
                h('button', {type: 'button', onclick: () => D.dup(id)}, '複製'),
                h('button', {type: 'button', onclick: () => D.remove(id)}, '刪除…')),
            refsEl(id),
            warns.length > 0 && h('ul', {class: 'warns'}, warns.map(w => h('li', null, w))),
            h('div', {class: 'fields'},
                h('span', {class: 'k' + (fx.img === undefined ? ' unset' : ''), title: 'img'}, '圖'),
                fieldInput({type: 'icon'}, fx.img, v => set(id, ['img'], v), 'img'),
                Object.entries(SC.PARTICLES).map(([k, d]) => [
                    h('span', {class: 'k' + (fx[k] === undefined ? ' unset' : ''), title: k}, d.label),
                    h('span', {class: 'iconField'},
                        h('input', {size: 16, dataset: {k, combo: 'dl-particles'}, value: fx[k] ?? '', onchange: e => set(id, [k], e.target.value.trim() || undefined)}),
                        fx[k] && h('a', {class: 'go', title: '跳到粒子分頁', onclick: () => SH.gotoTab('particle', [fx[k]])}, '↗'),
                        h('span', {class: 'dim'}, d.hint)),
                ]),
                fx.ice !== undefined ? iceBox(id, fx) : (!fx.zone?.fire || fx.cell !== undefined) && cellBox(id, fx),
                (isZone(id) || fx.zone !== undefined) && zoneBox(id, fx),
                SC.STAGES.filter(st => (SC.forKind(st, isZone(id)) && !fx.ice && !fx.zone?.fire) || fx[st.k] !== undefined).map(st => stageBox(id, fx, st)),
                otherBox(id, fx))),
        previewEl(id, fx, S.ext, zoneSize(id))));
}

// 區域預覽的格數：第一個用 zoneFx 指到它的技能的 zoneW×zoneH
function zoneSize(id)
{
    const r = refsOf(id).find(x => x.type === 'zone'), ab = r && S.ext.abilities[r.id];
    return ab ? {w: ab.zoneW ?? 1, h: ab.zoneH ?? 1, by: r.id} : null;
}

// ---------- 總覽表 ----------
function cellText(c, fx, id)
{
    if (c === '#kind') return isZone(id) ? '區域' : '效果';
    if (c === '#stages') return SC.STAGES.filter(s => fx[s.k] !== undefined).map(s => s.k).join(' ');
    if (c === '#refs') return refsOf(id).map(r => r.id).join(', ');
    const v = getAt(fx, c.split('.'));
    if (typeof v === 'boolean') return v ? '✔' : '';
    return v === undefined ? '' : String(v);
}

function tableCell(id, c)
{
    const fx = S.data[id];
    if (c === 'img') return h('td', {class: 'edit', onclick: async () => {const v = await IC.pickIcon(fx.img); if (v !== null) set(id, ['img'], v || undefined);}}, IC.iconEl(fx.img, 24));
    return h('td', {class: c === 'cell.size' ? 'n' : ''}, cellText(c, fx, id));
}

const HEAD = {'img': ['圖'], '#kind': ['種類'], 'cell.size': ['大小', 'cell.size'], 'cell.align': ['基準', 'cell.align'], 'cell.flash': ['閃', 'cell.flash'], '#stages': ['階段'], '#refs': ['用到的']};

// ---------- 畫面 ----------
function draw()
{
    const ids = Object.keys(S.data), miss = missing();
    renderDatalists({missing: miss, eases: SC.EASES, particles: Object.keys(S.ext.particles)});
    V.renderList([
        [n => `特效（${n}）`, ids.filter(id => !isUnused(id)), 'used'],
        [n => `未使用（${n}）`, ids.filter(isUnused), 'unused'],
        [n => `缺特效（${n}）`, miss, 'missing'],
    ]);
    for (const el of document.querySelectorAll('#list .item'))
        el.classList.toggle('ghost', !S.data[el.dataset.id] || isUnused(el.dataset.id));
    if (S.view === 'form') return renderForm();
    V.renderTable(SC.TABS, {
        inTab: () => true,
        sortKey: (id, c) => c.startsWith('#') || c === 'img' ? cellText(c, S.data[id], id) : getAt(S.data[id], c.split('.')),
        head: (c) => HEAD[c],
        cell: tableCell,
    });
}

// 每個 ability／item 往下找所有 effects 陣列（技能的 hits[].effects、道具的 effects…）
function collectRefs(data, tab, out)
{
    const walk = (v, owner) => {
        if (Array.isArray(v)) return v.forEach(x => walk(x, owner));
        if (!isObj(v)) return;
        if (Array.isArray(v.effects))
            for (const e of v.effects)
                if (isObj(e) && typeof e.id === 'string' && e.type !== 'action')
                {
                    const list = out[e.id] ??= [];
                    if (!list.some(r => r.tab === tab && r.id === owner)) list.push({tab, id: owner, type: e.type ?? ''});
                }
        for (const x of Object.values(v)) walk(x, owner);
    };
    for (const [id, v] of Object.entries(data))
    {
        walk(v, id);
        if (tab === 'ability' && typeof v?.zoneFx === 'string') (out[v.zoneFx] ??= []).push({tab, id, type: 'zone'});
        if (tab === 'ability' && v?.windup) (out.windup ??= []).push({tab, id, type: 'windup'});      // com_windup.js 的 FX
    }
}

async function loadRefs()
{
    const get = (f) => fetch(`/assets/json/${f}`, {cache: 'no-store'}).then(r => r.json()).catch(() => ({}));
    const [abilities, items, roles, parts, particles, prefabs] = await Promise.all([get('ability.json'), get('item.json'), get('role.json'), get('part.json'), get('particle.json'), get('prefab.json')]);
    const refs = {};
    collectRefs(abilities, 'ability', refs);
    collectRefs(items, 'item', refs);
    collectRefs(roles, 'role', refs);
    // prefab 的 png 零件掛的 fx（docs/prefab.md）：跳到場景分頁
    for (const [id, pf] of Object.entries(prefabs))
        for (const p of pf?.parts ?? [])
            if (typeof p?.fx === 'string' && !(refs[p.fx] ??= []).some(r => r.tab === 'scene' && r.id === id)) refs[p.fx].push({tab: 'scene', id, type: 'prefab'});
    S.refs = refs;
    Object.assign(S.ext, {roles, items, abilities, parts, particles});
}

(async () => {
    await loadRefs();
    render();
    IC.ready.then(render);
    D.listenGoto();
    D.start();
})();

// 給無頭測試用
window.__fx = {S, D, add, validate, validateAll, missing, isUnused, render, loadRefs, SC, PV};
