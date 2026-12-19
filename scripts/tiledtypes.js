import fs from 'fs';
import path from 'path';
import {fileURLToPath, pathToFileURL} from 'url';
import {ENUM, classMembers, objTypes} from '../src/data/caps.js';
import {FLOW} from '../src/data/flowdata.js';
import {stringify, eolOf, roundtrip} from '../tools/common/tiledjson.js';

// Tiled 自訂型別（game_02.tiled-project 的 propertyTypes）：每個 type 一個 class（Class 欄下拉、成員自動列出），
// 成員照 src/data/caps.js（能力的 props＋地圖／template 裡那個 type 用過的 FIXTURE_PROPS／OTHER_PROPS），下拉 enum 從資料 json／maps/ 產生（第一個選項＝空字串）
// 只換 propertyTypes、其他設定不動、內容一樣不寫；--migrate＝地圖／template 裡名字對得上 enum 成員的屬性補 propertytype（值不變，照 Tiled 排版寫回）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'public/assets');
const PROJECT = path.join(ROOT, 'game_02.tiled-project');

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ASSETS, rel), 'utf8'));

function walk(dir, ext, pre = '', out = [])
{
    for (const f of fs.readdirSync(dir, {withFileTypes: true}))
    {
        if (f.name.startsWith('.')) continue;
        if (f.isDirectory()) walk(path.join(dir, f.name), ext, `${pre}${f.name}/`, out);
        else if (f.name.endsWith(ext)) out.push(`${pre}${f.name}`);
    }
    return out;
}

export function enumValues()
{
    const sorted = (a) => ['', ...[...a].sort()];
    const roles = readJson('json/role.json');
    return {
        [ENUM.prefab]: sorted(Object.keys(readJson('json/prefab.json'))),
        [ENUM.role]: sorted(Object.keys(roles).filter(id => roles[id].kind !== 'player')),
        [ENUM.item]: sorted(Object.keys(readJson('json/item.json'))),
        [ENUM.map]: sorted(walk(path.join(ASSETS, 'maps'), '.json').map(f => f.slice(0, -5))),
        [ENUM.particle]: sorted(Object.keys(readJson('json/particle.json'))),
        [ENUM.water]: sorted(Object.keys(readJson('json/water.json'))),
        [ENUM.flow]: ['', ...Object.keys(FLOW)],
    };
}

const DEF = {string: '', int: 0, float: 0, bool: false};
const ENUMS = new Set(Object.values(ENUM));

// 走過所有 template／地圖物件：cb(物件, type, 要寫回時標髒的函式)；type 照 type＞class＞template 的
function eachObject(cb)
{
    const tplType = {};
    for (const f of walk(path.join(ASSETS, 'templates'), '.tj'))
    {
        const rel = `templates/${f}`, text = fs.readFileSync(path.join(ASSETS, rel), 'utf8'), data = JSON.parse(text);
        const type = data.object?.type || data.object?.class || '';
        tplType[path.join(ASSETS, rel)] = type;
        let dirty = false;
        if (data.object) cb(data.object, type, () => dirty = true);
        if (dirty) cb.save?.(rel, text, data);
    }
    for (const f of walk(path.join(ASSETS, 'maps'), '.json'))
    {
        const rel = `maps/${f}`, text = fs.readFileSync(path.join(ASSETS, rel), 'utf8');
        const data = JSON.parse(text);
        if (!data.layers) continue;
        let dirty = false;
        const visit = (layers) => layers.forEach(l => {
            if (l.layers) visit(l.layers);
            for (const o of l.objects ?? [])
            {
                const type = o.type || o.class || (o.template ? tplType[path.resolve(path.dirname(path.join(ASSETS, rel)), o.template)] : '') || '';
                cb(o, type, () => dirty = true);
            }
        });
        visit(data.layers);
        if (dirty) cb.save?.(rel, text, data);
    }
}

// 地圖／template 裡每個 type 實際寫過的屬性名 {type: Set}（class 只列用到的共用成員）
export function usedProps()
{
    const out = {};
    eachObject((o, type) => o.properties?.forEach(p => (out[type] ??= new Set()).add(p.name)));
    return out;
}

export function propertyTypes()
{
    const usages = readJson('json/usage.json');
    const members = classMembers(usages, usedProps());
    const out = [];
    let id = 1;
    for (const [name, values] of Object.entries(enumValues()))
        out.push({id: id++, name, storageType: 'string', type: 'enum', values, valuesAsFlags: false});
    for (const type of objTypes(usages))
    {
        const ms = Object.entries(members[type] ?? {}).map(([n, [t, v]]) => (ENUMS.has(t)
            ? {name: n, propertyType: t, type: 'string', value: v ?? ''}
            : {name: n, type: t, value: v ?? DEF[t]}));
        out.push({color: '#ffa0a0a4', drawFill: true, id: id++, members: ms, name: type, type: 'class', useAs: ['object']});
    }
    return out;
}

// 型別 → 那個 class 的 {成員名: enum 名}
function enumMembers()
{
    const out = {};
    for (const [type, ms] of Object.entries(classMembers(readJson('json/usage.json'))))
        out[type] = Object.fromEntries(Object.entries(ms).filter(([, [t]]) => ENUMS.has(t)).map(([n, [t]]) => [n, t]));
    return out;
}

// 屬性補上 propertytype（Tiled 的 key 順序：name, propertytype, type, value）；回傳有沒有改
function tagProps(props, enums)
{
    let changed = false;
    props?.forEach((p, i) => {
        const e = enums?.[p.name];
        if (!e || p.propertytype === e || p.type !== 'string') return;
        props[i] = {name: p.name, propertytype: e, type: p.type, value: p.value};
        changed = true;
    });
    return changed;
}

export function migrate({write = true} = {})
{
    const enums = enumMembers(), changed = [], skipped = [];
    const cb = (o, type, dirty) => {if (tagProps(o.properties, enums[type])) dirty();};
    cb.save = (rel, text, data) => {
        if (!roundtrip(text)) {skipped.push(rel); return;}
        if (write) fs.writeFileSync(path.join(ASSETS, rel), stringify(data, eolOf(text)), 'utf8');
        changed.push(rel);
    };
    eachObject(cb);
    return {changed, skipped};
}

export function run({write = true} = {})
{
    const text = fs.readFileSync(PROJECT, 'utf8');
    const proj = JSON.parse(text);
    proj.propertyTypes = propertyTypes();
    const next = JSON.stringify(proj, null, 4).replace(/\n/g, eolOf(text)) + eolOf(text);
    const changed = next !== text;
    if (changed && write) fs.writeFileSync(PROJECT, next, 'utf8');
    const n = proj.propertyTypes.length;
    return {ok: true, changed, count: `${n} 個型別（enum ${Object.keys(ENUM).length}、class ${n - Object.keys(ENUM).length}）`};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
{
    const r = run();
    console.log(`tiled-project：${r.count}${r.changed ? '（已更新）' : ''}`);
    if (process.argv.includes('--migrate'))
    {
        const m = migrate();
        console.log(`補 propertytype：${m.changed.length} 個檔`);
        m.skipped.forEach(f => console.warn(`跳過（排版不是 Tiled 的樣子）：${f}`));
    }
}
