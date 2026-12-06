// 地圖（maps/**/*.json）跟 template（templates/**/*.tj）裡指到某個角色 id 的地方：物件自己的屬性 id、template 的屬性 id（用那個 template 的地圖列出來）
// 角色分頁改名時連帶改（地圖照 Tiled 排版寫回、template 只換那個值），刪除時有人用就擋
// prop 換成 'prefab' 就是 prefab 的引用（場景分頁 prefab 改名／刪除用）
import * as FS from './fs.js';
import {stringify, eolOf} from './tiledjson.js';
import {joinPath} from '../../src/data/navgrid.js';

async function walk(dir, pre, ext, out = [])
{
    const {dirs, files} = await FS.listDir(dir);
    for (const f of files) if (f.name.endsWith(ext) && !f.name.startsWith('_')) out.push({rel: `${pre}${f.name}`, fh: f});
    for (const d of dirs) if (!d.name.startsWith('_') && !d.name.startsWith('.')) await walk(d, `${pre}${d.name}/`, ext, out);
    return out;
}
const dirOf = (p) => p.slice(0, p.lastIndexOf('/'));
const propOf = (o, prop) => o?.properties?.find(p => p.name === prop);
const objects = (map) => (map.layers ?? []).filter(l => l.type === 'objectgroup').flatMap(l => l.objects);

// → {maps: [{rel, oids}]（物件自己寫 id 的）, tpls: [{rel, maps: [rel]}]}（相對 public/assets）
export async function roleRefs(assets, rid, prop = 'id')
{
    const idProp = (o) => propOf(o, prop);
    const tpls = new Map();
    const td = await FS.tryDir(assets, 'templates');
    for (const f of td ? await walk(td, 'templates/', '.tj') : [])
    {
        try {if (String(idProp(JSON.parse(await (await f.fh.getFile()).text()).object)?.value) === rid) tpls.set(f.rel, []);}
        catch {}
    }
    const maps = [];
    const md = await FS.tryDir(assets, 'maps');
    for (const f of md ? await walk(md, 'maps/', '.json') : [])
    {
        let map;
        try {map = JSON.parse(await (await f.fh.getFile()).text());} catch {continue;}
        const oids = [];
        for (const o of objects(map))
        {
            const own = idProp(o);
            if (own) {if (String(own.value) === rid) oids.push(o.id); continue;}
            const t = o.template && joinPath(dirOf(f.rel), o.template);
            if (t && tpls.has(t) && !tpls.get(t).includes(f.rel)) tpls.get(t).push(f.rel);
        }
        if (oids.length) maps.push({rel: f.rel, oids});
    }
    return {maps, tpls: [...tpls].map(([rel, m]) => ({rel, maps: m}))};
}

// 指到 rid（prop）而且自己有 need 屬性的地圖物件／template：['maps/x.json：物件 3', 'templates/y.tj（template）']
export async function refsWith(assets, rid, prop, need)
{
    const out = [], tpls = new Set();
    const td = await FS.tryDir(assets, 'templates');
    for (const f of td ? await walk(td, 'templates/', '.tj') : [])
    {
        let o;
        try {o = JSON.parse(await (await f.fh.getFile()).text()).object;} catch {continue;}
        if (String(propOf(o, prop)?.value) !== rid) continue;
        tpls.add(f.rel);
        if (propOf(o, need)) out.push(`${f.rel}（template）`);
    }
    const md = await FS.tryDir(assets, 'maps');
    for (const f of md ? await walk(md, 'maps/', '.json') : [])
    {
        let map;
        try {map = JSON.parse(await (await f.fh.getFile()).text());} catch {continue;}
        const oids = objects(map).filter(o => {
            const own = propOf(o, prop);
            const mine = own ? String(own.value) === rid : !!o.template && tpls.has(joinPath(dirOf(f.rel), o.template));
            return mine && propOf(o, need);
        }).map(o => o.id);
        if (oids.length) out.push(`${f.rel}：物件 ${oids.join('、')}`);
    }
    return out;
}

export const refLines = (refs) => [
    ...refs.maps.map(m => `${m.rel}：物件 ${m.oids.join('、')}`),
    ...refs.tpls.map(t => `${t.rel}（template${t.maps.length ? `，${t.maps.join('、')} 在用` : '，沒有地圖在用'}）`),
];
export const refCount = (refs) => refs.maps.length + refs.tpls.length;

// 改名：地圖物件自己的 id、template 的 id；回傳寫了哪些檔（相對 assets）
export async function renameRoleRefs(assets, refs, from, to, prop = 'id')
{
    const done = [];
    for (const m of refs.maps)
    {
        const {dir, file} = await FS.resolveFile(assets, m.rel);
        const text = await (await file.getFile()).text(), map = JSON.parse(text);
        for (const o of objects(map)) {const p = propOf(o, prop); if (p && String(p.value) === from) p.value = to;}
        await FS.writeFile(dir, file.name, new Blob([stringify(map, eolOf(text))]));
        done.push(m.rel);
    }
    // template 是 Tiled 另一種排版，只換那個值、其他一字不動
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const t of refs.tpls)
    {
        const {dir, file} = await FS.resolveFile(assets, t.rel);
        const text = await (await file.getFile()).text();
        const re = new RegExp(`("name"\\s*:\\s*"${prop}"\\s*,(?:\\s*"propertytype"\\s*:\\s*"\\w+"\\s*,)?(?:\\s*"type"\\s*:\\s*"string"\\s*,)?\\s*"value"\\s*:\\s*)"${esc(from)}"`);
        if (!re.test(text)) throw new Error(`${t.rel} 找不到 ${prop}「${from}」`);
        await FS.writeFile(dir, file.name, new Blob([text.replace(re, `$1"${to}"`)]));
        done.push(t.rel);
    }
    return done;
}
