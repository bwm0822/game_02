import {astar, Graph} from '../core/astar.js';
import {thumbOf} from '../core/prefab.js';
import {capsOf, usageOf} from './caps.js';

// 路網的格子權重＋A*：scripts/navgraph.js（node）跟角色分頁的作息地圖（瀏覽器）共用
// 規則要跟遊戲的 Map._createGraph()／View 物件登記一致；不碰 fs，讀檔由呼叫端傳 readJson(相對 assets 的路徑)

export const W_BLOCK = 1000;       // 同 GM.W.BLOCK
export const W_ITEM = 1000;        // 同 View 預設 weight
export const W_BRIDGE = 2;         // 橋的圖塊(tileset 屬性 bridge)沒寫 weight：走得過去，又不會被當成空地(同玩家蓋的橋)
export const W_DOOR = 20;          // 同 GM.W.DOOR

const num = (v)=>v==null||v==='' ? null : Number(v);

export function joinPath(dir, rel)
{
    const out = dir ? dir.split('/') : [];
    for(const s of rel.split('/'))
    {
        if(s==='..') {out.pop();}
        else if(s && s!=='.') {out.push(s);}
    }
    return out.join('/');
}

const dirOf = (p)=>p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';

// Tiled 物件：套用 template（tpl＝template 檔的內容），回傳 {id,name,type,gid,x,y,width,height,props,raw}；raw＝地圖裡原本的物件
export function resolveObject(obj, tpl)
{
    const base = tpl?.object ?? {};
    const props = {};
    for(const p of base.properties??[]) {props[p.name]=p.value;}
    for(const p of obj.properties??[]) {props[p.name]=p.value;}
    return {
        raw: obj,
        id: obj.id,
        name: obj.name || base.name || '',
        type: obj.type || obj.class || base.type || base.class || '',
        gid: obj.gid ?? base.gid,
        x: obj.x, y: obj.y,
        width: obj.width ?? base.width ?? 0,
        height: obj.height ?? base.height ?? 0,
        props,
    };
}

// 同 View._resolveAxis()
function resolveAxis(a, b, size, total)
{
    if(a!=null && b!=null) {}
    else if(a!=null) {b = (size!=null) ? total-a-size : 0;}
    else if(b!=null) {a = (size!=null) ? total-b-size : 0;}
    else {b = 0; a = (size!=null) ? total-b-size : 0;}
    return {a, size:total-a-b};
}

// 依 Phaser createFromObjects + View(_addGrid/_setAnchor) 的規則，算出單張圖物件在世界座標的各個位置(grid 量圖片的邊，沒寫＝整張圖)
export function placeObject(o)
{
    const w = o.width, h = o.height, p = o.props;
    // Phaser 把物件放在視覺中心(Tiled 的 tile 物件以左下為原點，其他以左上)
    const cen = {x:o.x + w/2, y:o.gid ? o.y - h/2 : o.y + h/2};

    const gh = resolveAxis(num(p.gl), num(p.gr), num(p.gw), w);
    const gv = resolveAxis(num(p.gt), num(p.gb), num(p.gh), h);
    let grid = {w:gh.size, h:gv.size};
    let posG = {x:cen.x - w/2 + gh.a + gh.size/2, y:cen.y - h/2 + gv.a + gv.size/2};

    // 錨點：al/ar/at/ab 量圖片的邊，沒寫的軸＝中心(同 View._setAnchor)
    let ax = 0, ay = 0;
    if(p.al!=null) {ax = -w/2 + num(p.al);} else if(p.ar!=null) {ax = w/2 - num(p.ar);}
    if(p.at!=null) {ay = -h/2 + num(p.at);} else if(p.ab!=null) {ay = h/2 - num(p.ab);}
    let pos = {x:cen.x + ax, y:cen.y + ay};

    // prefab(同 ItemView)：錨點＝縮圖中心往回挪 thumb 中心；grid 相對錨點、沒寫＝不佔格，Tiled 寫了量邊 gl… 才照上面量縮圖
    if(o.pf)
    {
        const t = thumbOf(o.pf);
        pos = {x:cen.x - t.x - t.w/2, y:cen.y - t.y - t.h/2};
        if(!['gl','gr','gw','gt','gb','gh'].some(k=>p[k]!=null))
        {
            const g = o.pf.grid;
            grid = g ? {w:g.w, h:g.h} : {w:0, h:0};
            posG = g ? {x:pos.x + g.x + g.w/2, y:pos.y + g.y + g.h/2} : pos;
        }
    }

    const rel = p.json_pts ? JSON.parse(p.json_pts) : o.pf?.pts;    // Tiled 優先(同 ItemView)
    const pts = rel?.length ? rel.map(d=>({x:pos.x+d.x, y:pos.y+d.y})) : [posG];
    return {cen, posG, grid, pts};
}

// grid 方塊(中心 posG、寬高 w,h)佔的格子範圍 {x0,y0,x1,y1}(含)：比一格大＝四邊往內縮 2px 量壓到的格子，不然＝中心那格
// 遊戲(Map.footprint)跟工具共用，佔格的唯一來源
export function footprint(posG, {w, h}, tw=32, th=32)
{
    const fx = (x)=>Math.floor(x/tw), fy = (y)=>Math.floor(y/th);
    if(w>tw || h>th)
    {
        const w2 = Math.floor(w/2)-2, h2 = Math.floor(h/2)-2;
        return {x0:fx(posG.x-w2), y0:fy(posG.y-h2), x1:fx(posG.x+w2), y1:fy(posG.y+h2)};
    }
    const x = fx(posG.x), y = fy(posG.y);
    return {x0:x, y0:y, x1:x, y1:y};
}

// 角色的體型 {tw,th,ax,ay}：錨點站在格心時 grid 佔幾格，錨點在第幾欄(ax，從左數)、第幾列(ay，從下數)；沒 grid＝1×1
export function bodyOf(grid, tw=32, th=32)
{
    if(!grid) {return {tw:1, th:1, ax:0, ay:0};}
    const f = footprint({x:tw/2+grid.x+grid.w/2, y:th/2+grid.y+grid.h/2}, grid, tw, th);
    return {tw:f.x1-f.x0+1, th:f.y1-f.y0+1, ax:-f.x0, ay:f.y1};
}

// 錨點格 → 身體每一格 [[tx,ty],…]
export function bodyTiles(tx, ty, {tw=1, th=1, ax=0, ay=0}={})
{
    const out = [];
    for(let dy=0; dy<th; dy++) {for(let dx=0; dx<tw; dx++) {out.push([tx-ax+dx, ty+ay-dy]);}}
    return out;
}

export function objectWeight(o)
{
    if(o.caps?.includes('door')) {return W_DOOR;}    // 關著的門 NPC 撞到會打開(COM_Door)，路網當成可通行
    if(o.props.weight!=null) {return num(o.props.weight);}
    if(o.pf?.weight!=null) {return num(o.pf.weight);}     // Tiled 屬性＞prefab＞預設(同 ItemView)
    if(o.type==='point' || o.type==='pickup' || o.type==='npc' || o.type==='water') {return 0;}
    return W_ITEM;
}

// tilesets＝跟 map.tilesets 對齊的 tileset 內容（外部 tsj 已讀進來）
function tileLut(map, tilesets)
{
    const lut = [];     // gid -> {collide, weight}
    map.tilesets.forEach((ts,i)=>{
        for(const t of tilesets[i].tiles??[])
        {
            if(!t.properties) {continue;}
            lut[ts.firstgid + t.id] = Object.fromEntries(t.properties.map(p=>[p.name,p.value]));
        }
    });
    return lut;
}

// flags＝true 保留翻轉旗標（高 3 bit），畫圖用
export function decodeLayer(layer, flags=false)
{
    const mask = flags ? 0xffffffff : 0x1fffffff;
    if(Array.isArray(layer.data)) {return flags ? layer.data : layer.data.map(v=>v & 0x1fffffff);}
    if(layer.encoding==='base64' && !layer.compression)
    {
        const bin = atob(layer.data);
        const out = [];
        for(let i=0;i<bin.length;i+=4)
        {
            const v = bin.charCodeAt(i) | bin.charCodeAt(i+1)<<8 | bin.charCodeAt(i+2)<<16 | bin.charCodeAt(i+3)<<24;
            out.push(((v>>>0) & mask)>>>0);
        }
        return out;
    }
    throw new Error(`不支援的 tile layer 編碼：${layer.name} ${layer.encoding}/${layer.compression}`);
}

// 同 Map._createGraph() + 物件登記的 weight(Map.updateGrid／footprint)；回傳 grid[ty][tx]，0＝牆
export function buildGrid(map, tilesets, objs)
{
    const cols = map.width, rows = map.height, tw = map.tilewidth, th = map.tileheight;
    const grid = Array.from({length:rows}, ()=>new Array(cols).fill(1));
    const lut = tileLut(map, tilesets);

    const water = new Set();
    for(const layer of map.layers)
    {
        if(layer.type!=='tilelayer') {continue;}
        decodeLayer(layer).forEach((gid,i)=>{
            const p = lut[gid];
            if(!p || (water.has(i) && !p.bridge)) {return;}     // 疊在水上的，除了橋都是裝飾
            if(p.water) {water.add(i);}
            const tx = i % cols, ty = Math.floor(i / cols);
            if(p.collide) {grid[ty][tx]=0;}
            else if(p.bridge || p.weight!=null) {grid[ty][tx]=p.weight ?? W_BRIDGE;}
        });
    }

    for(const o of objs)
    {
        const wei = objectWeight(o);
        if(!wei) {continue;}
        const {posG, grid:g} = placeObject(o);
        if(!g.w || !g.h) {continue;}
        const f = footprint(posG, g, tw, th);
        for(let ty=Math.max(0,f.y0); ty<=Math.min(rows-1,f.y1); ty++)
        {
            for(let tx=Math.max(0,f.x0); tx<=Math.min(cols-1,f.x1); tx++) {grid[ty][tx] += wei;}
        }
    }

    // A* 只把 0 當牆，這裡把 BLOCK 以上(物件佔住的格子)也當牆
    return grid.map(row=>row.map(w=>w<=0||w>=W_BLOCK ? 0 : w));
}

// 物件的站位格子（json_pts 有幾個就幾格），夾在地圖內
export function objectTiles(map, o)
{
    return placeObject(o).pts.map(p=>[
        Math.min(map.width-1, Math.max(0, Math.floor(p.x/map.tilewidth))),
        Math.min(map.height-1, Math.max(0, Math.floor(p.y/map.tileheight)))]);
}

// sp → ep 的格子路徑（不含起點，[[tx,ty],...]），走不到回 null；起訖點本身就算被物件佔住也允許站上去；斜走時側格有擋就不行(同 Map)
export function findPath(grid, sp, ep)
{
    if(sp[0]===ep[0] && sp[1]===ep[1]) {return [];}
    const g = grid.map(r=>r.slice());
    g[sp[1]][sp[0]] = g[sp[1]][sp[0]] || 1;
    g[ep[1]][ep[0]] = g[ep[1]][ep[0]] || 1;
    const graph = new Graph(g, {diagonal:true, solid:n=>!grid[n.x][n.y]});
    const res = astar.search(graph, graph.grid[sp[1]][sp[0]], graph.grid[ep[1]][ep[0]]);
    return res.length ? res.map(n=>[n.y, n.x]) : null;
}

// 從 sp 到 eps 任一點的最短路徑（[[tx,ty],...]），都走不到回 null
export function bestPath(grid, sp, eps)
{
    let best = null;
    for(const ep of eps)
    {
        const p = findPath(grid, sp, ep);
        if(p && (!best || p.length<best.length)) {best = p;}
        if(best?.length===0) {break;}
    }
    return best;
}

// 讀一張地圖＋它的 template／tileset：readJson(相對 assets 的路徑) 可同步或 async，找不到回 null
// 回傳 {map, tilesets（跟 map.tilesets 對齊的內容）, objs, tpls（obj.template → template 內容）}
export async function loadMap(mapName, readJson)
{
    const file = `maps/${mapName}.json`;
    let map = await readJson(file);
    if(!map) {return null;}
    const dir = dirOf(file);
    const tpls = {};
    for(const l of map.layers)
    {
        if(l.type!=='objectgroup') {continue;}
        for(const o of l.objects) {if(o.template && !(o.template in tpls)) {tpls[o.template] = await readJson(joinPath(dir, o.template));}}
    }
    const tilesets = [];
    for(const ts of map.tilesets) {tilesets.push(ts.source ? await readJson(joinPath(dir, ts.source)) : ts);}
    // Tiled 放 template 時不會把 template 的 tileset 加進地圖：沒有的接在最後面(同遊戲的 TileMap._preload_TemplateTileset)，map 換成淺拷貝不動原物件
    const have = new Set(map.tilesets.filter(t=>t.source).map(t=>joinPath(dir, t.source)));
    const span = (ts)=>ts?.tiles?.length && !ts.image ? Math.max(...ts.tiles.map(t=>t.id)) + 1 : (ts?.tilecount ?? 0);
    const up = '../'.repeat(dir.split('/').length);
    for(const [path, tpl] of Object.entries(tpls))
    {
        if(!tpl?.tileset) {continue;}
        const src = joinPath(dirOf(joinPath(dir, path)), tpl.tileset.source);
        if(have.has(src)) {continue;}
        have.add(src);
        const firstgid = Math.max(1, ...map.tilesets.map((t,i)=>t.firstgid + span(tilesets[i])));
        map = {...map, tilesets:[...map.tilesets, {firstgid, source:up + src}]};
        tilesets.push(await readJson(src));
    }
    const objs = map.layers
        .filter(l=>l.type==='objectgroup')
        .flatMap(l=>l.objects.map(o=>resolveObject(o, tpls[o.template])));
    const prefabs = objs.some(o=>o.props.prefab) ? await readJson('json/prefab.json') ?? {} : {};
    const usages = await readJson('json/usage.json') ?? {};
    objs.forEach(o=>attachCaps(o, prefabs, usages));
    return {map, tilesets, objs, tpls, usages};
}

// resolveObject() 的結果掛上 pf(prefab.json 那筆，placeObject 照它算錨點／grid；查不到＝null 交給 mapcheck 報錯)、usage 跟 caps(同遊戲 Fixture)
export function attachCaps(o, prefabs, usages)
{
    if(o.props.prefab) {o.pf = prefabs?.[o.props.prefab] ?? null;}
    o.usage = usageOf(o.type, o.pf);
    o.caps = capsOf(o.usage, usages);
    return o;
}
