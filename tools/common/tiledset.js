// 一種東西（prefab、角色）在 Tiled 的三件組：縮圖 png、圖片集合型 tsj 一格（tile id 一旦給了就不換，地圖裡的 gid 才不會跑掉）、template
// cfg：{png（相對 assets 的資料夾）, tsj（tilesets/ 底下的檔名）, tpl（相對 assets 的資料夾）, key(id)＝縮圖檔名（不含 .png）}
// 函式的 assets 都是 public/assets 的 handle
import * as FS from './fs.js';
import {stringify, eolOf} from './tiledjson.js';
import {joinPath} from '../../src/data/navgrid.js';

export async function mkdirs(root, path)
{
    let d = root;
    for (const seg of path.split('/')) d = await d.getDirectoryHandle(seg, {create: true});
    return d;
}

export async function tryPath(root, path)
{
    try {return await FS.resolveDir(root, path);} catch {return null;}
}

export async function readJson(dir, name)
{
    const fh = dir && await FS.tryFile(dir, name);
    if (!fh) return null;
    const text = await (await fh.getFile()).text();
    return {data: JSON.parse(text), eol: eolOf(text)};
}

export async function writeJson(dir, name, data, eol = '\n')
{
    await FS.writeFile(dir, name, new Blob([stringify(data, eol)]));
}

// Tiled 存檔時物件的 key 照字母排
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const toBlob = (cv) =>new Promise(res => cv.toBlob(res, 'image/png'));

// 地圖 maps/**/*.json 逐張：fn(map, rel)＝改了回傳 true 就照 Tiled 排版寫回；回傳寫了哪些（相對 assets）
export async function eachMap(assets, fn)
{
    const done = [];
    const maps = await tryPath(assets, 'maps');
    const walk = async (dir, pre) => {
        const {dirs, files} = await FS.listDir(dir);
        for (const f of files.filter(x => x.name.endsWith('.json')))
        {
            const rel = `${pre}${f.name}`, text = await (await f.getFile()).text();
            let map;
            try {map = JSON.parse(text);} catch {continue;}
            if (!map.layers || !await fn(map, rel, text)) continue;
            await FS.writeFile(dir, f.name, new Blob([stringify(map, eolOf(text))]));
            done.push(rel);
        }
        for (const d of dirs) if (!d.name.startsWith('.')) await walk(d, `${pre}${d.name}/`);
    };
    if (maps) await walk(maps, 'maps/');
    return done;
}

export const mapObjects = (map) => (map.layers ?? []).filter(l => l.type === 'objectgroup').flatMap(l => l.objects);
const dirOf = (p) => p.slice(0, p.lastIndexOf('/'));
export const tplOfObj = (o, rel) => o.template && joinPath(dirOf(rel), o.template);

export function tiledSet(cfg)
{
    const tsjName = cfg.tsj.replace(/\.tsj$/, '');
    const imgPath = (id) => `../${cfg.png}/${cfg.key(id)}.png`;
    const own = (id) => `${cfg.tpl}/${id}.tj`;

    async function readTsj(assets)
    {
        const dir = await mkdirs(assets, 'tilesets');
        const r = await readJson(dir, cfg.tsj);
        const data = r?.data ?? {columns: 0, grid: {height: 1, orientation: 'orthogonal', width: 1}, margin: 0, name: tsjName, spacing: 0,
                                  tilecount: 0, tiledversion: '1.11.0', tileheight: 1, tiles: [], tilewidth: 1, type: 'tileset', version: '1.10'};
        data.tiles ??= [];
        return {dir, data, eol: r?.eol};
    }

    async function writeTsj(t)
    {
        t.data.tilecount = t.data.tiles.length;
        t.data.tilewidth = Math.max(1, ...t.data.tiles.map(x => x.imagewidth));
        t.data.tileheight = Math.max(1, ...t.data.tiles.map(x => x.imageheight));
        await writeJson(t.dir, cfg.tsj, t.data, t.eol);
    }

    // 產生／更新一筆：cv＝縮圖 canvas；obj(old)＝template 物件（old＝已有的、沒有＝null），寬高、gid 這裡補；回傳 tile id
    async function sync(assets, id, cv, obj)
    {
        await FS.writeFile(await mkdirs(assets, cfg.png), `${cfg.key(id)}.png`, await toBlob(cv));
        const t = await readTsj(assets);
        let tile = t.data.tiles.find(x => x.image === imgPath(id));
        if (!tile)
        {
            tile = {id: Math.max(-1, ...t.data.tiles.map(x => x.id)) + 1, image: imgPath(id)};
            t.data.tiles.push(tile);
        }
        tile.imagewidth = cv.width;
        tile.imageheight = cv.height;
        await writeTsj(t);
        const dir = await mkdirs(assets, cfg.tpl);
        const old = await readJson(dir, `${id}.tj`);
        const o = sortKeys(Object.assign(obj(old?.data?.object ?? null), {gid: tile.id + 1, width: cv.width, height: cv.height}));
        const up = '../'.repeat(cfg.tpl.split('/').length);
        await writeJson(dir, `${id}.tj`, {object: o, tileset: {firstgid: 1, source: `${up}tilesets/${cfg.tsj}`}, type: 'template'}, old?.eol);
        return tile.id;
    }

    // 刪除：縮圖 png、tsj 那格、自己的 template（地圖有用的話呼叫端先擋）
    async function drop(assets, id)
    {
        const png = await tryPath(assets, cfg.png);
        if (png && await FS.tryFile(png, `${cfg.key(id)}.png`)) await FS.removeFile(png, `${cfg.key(id)}.png`);
        const t = await readTsj(assets);
        const n = t.data.tiles.length;
        t.data.tiles = t.data.tiles.filter(x => x.image !== imgPath(id));
        if (t.data.tiles.length !== n) await writeTsj(t);
        const tpl = await tryPath(assets, cfg.tpl);
        if (tpl && await FS.tryFile(tpl, `${id}.tj`)) await FS.removeFile(tpl, `${id}.tj`);
    }

    // 改名：自己的 template 檔名（地圖裡指到它的路徑跟著改）、縮圖 png、tsj 那格的圖；template 裡的屬性值呼叫端改；回傳改了哪些檔
    async function rename(assets, from, to)
    {
        const done = [];
        const tpl = await tryPath(assets, cfg.tpl);
        if (tpl && await FS.tryFile(tpl, `${from}.tj`))
        {
            await FS.renameFile(tpl, `${from}.tj`, `${to}.tj`);
            done.push(own(to));
            done.push(...await eachMap(assets, (map, rel) => {
                let hit = false;
                for (const o of mapObjects(map))
                {
                    if (tplOfObj(o, rel) !== own(from)) continue;
                    o.template = o.template.replace(/[^/]+\.tj$/, `${to}.tj`);
                    hit = true;
                }
                return hit;
            }));
        }
        const png = await tryPath(assets, cfg.png);
        if (png && await FS.tryFile(png, `${cfg.key(from)}.png`)) await FS.renameFile(png, `${cfg.key(from)}.png`, `${cfg.key(to)}.png`);
        const t = await readTsj(assets);
        const tile = t.data.tiles.find(x => x.image === imgPath(from));
        if (tile) {tile.image = imgPath(to); await writeTsj(t);}
        return done;
    }

    return {sync, drop, rename, own, imgPath, readTsj};
}
