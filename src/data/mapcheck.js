// 地圖上的角色物件檢查（工具的地圖分頁、scripts/maps.js 共用）：type npc＋屬性 id 的物件
// 位置照 RoleView._setAnchor()：有大小的物件（tile 物件以左下為原點、其他以左上）＝左下角＋roleFoot()（role.json 的 thumb，沒有＝左下角那一格的中心），點物件＝點本身＝root（站的那格）
import {buildGrid, bodyOf, bodyTiles, placeObject, footprint} from './navgrid.js';
import {objTypes, usageOf, capsOf, CAPS} from './caps.js';

// 工具畫角色、點選用的大概範圍：寬 FIG.w、高 FIG.h，中心在錨點＋(0, FIG.cy)（站在錨點那格、往上兩格高）
export const FIG = {w: 32, h: 64, cy: -16};

export const isRoleObj = (o) => o.type === 'npc' && o.props?.id != null && o.props.id !== '';
// 門＝有 port 能力（navgrid 的 attachCaps()）＋屬性 map（要去的地圖，相對 maps/）、entry（落腳點＝那張圖上同名的物件）
export const isPortObj = (o) => !!o.caps?.includes('port') && o.props?.map != null && o.props.map !== '';

// namesOf(地圖名)＝那張圖的物件名稱 Set（地圖不存在／讀不到＝null）；地圖不存在＝錯誤、落腳點找不到／門上寫 ambient＝警告、沒問題＝null
export function portIssue(o, namesOf)
{
    const map = String(o.props.map), to = String(o.props.entry ?? ''), self = o.name ? `門「${o.name}」` : '門';
    const names = namesOf(map);
    if (!names) return {level: 'error', msg: `${self}指到不存在的地圖「${map}」`};
    if (!names.has(to)) return {level: 'warn', msg: `${self}的落腳點「${to}」在 ${map} 找不到`};
    if (o.props.ambient != null) return {level: 'warn', msg: `${self}寫了 ambient（沒作用），環境光改寫在 ${map} 的地圖屬性 ambient／indoor`};
    return null;
}

// 錨點相對 Tiled 物件左下角的位置（錨點＝左下角＋(x, −y)）：role.json 有 thumb（縮圖框，相對錨點）照它，沒有＝左下角那一格的中心（同 RoleView._setAnchor）
export const roleFoot = (role, tw = 32, th = 32) => (role?.thumb ? {x: -role.thumb.x, y: role.thumb.y + role.thumb.h} : {x: tw / 2, y: th / 2});

// root＝錨點（站的那格的中心）；cen／w／h＝工具畫角色的大概範圍（FIG）；role＝role.json 那筆（看 thumb）
export function placeOf(o, tw = 32, th = 32, role = null)
{
    const w = o.width ?? 0, hh = o.height ?? 0;
    const bottom = o.gid ? o.y : o.y + hh, f = roleFoot(role, tw, th);
    const root = w > 0 ? {x: o.x + f.x, y: bottom - f.y} : {x: o.x, y: o.y};
    return {root, cen: {x: root.x, y: root.y + FIG.cy}, w: FIG.w, h: FIG.h};
}

// 不用格子就能查的：角色不存在（error）、玩家角色（error）、具名 NPC（warn，作息也會生出來）
export function roleIssues(rid, roles)
{
    const r = roles[rid];
    if (!r) return [{level: 'error', msg: `role.json 沒有角色「${rid}」`}];
    if (r.kind === 'player') return [{level: 'error', msg: `「${rid}」是玩家角色`}];
    if (r.kind === 'npc') return [{level: 'warn', msg: `「${rid}」是具名 NPC，作息也會生出來，遊戲裡可能出現兩個`}];
    return [];
}

// 遊戲會建成 GameObject 的 Tiled type＝caps.js 的 objTypes()（usage.json 的 key＋pickup/npc/point）；空 type＝純標記／資料，不建
// 有 prefab（attachCaps 掛了 pf）：usage 照 prefab，type 是別的 usage＝警告（template 的 type 會跟著 prefab）
export function typeIssue(o, usages)
{
    if (o.type && !objTypes(usages).includes(o.type)) return {level: 'warn', msg: `type「${o.type}」遊戲不認識，不會建出來`};
    if (o.pf && o.type && usages?.[o.type] && o.type !== usageOf(o.type, o.pf)) return {level: 'warn', msg: `type「${o.type}」跟 prefab「${o.props.prefab}」的 usage「${usageOf(o.type, o.pf)}」不一樣，遊戲照 prefab`};
    return null;
}

// 物件（或它的 template）的 prefab 屬性指到 prefab.json 沒有的條目＝錯誤（docs/prefab.md）
export const isPrefabObj = (o) => o.props?.prefab != null && o.props.prefab !== '';
export function prefabIssue(o, prefabs)
{
    const id = String(o.props.prefab);
    return prefabs?.[id] ? null : {level: 'error', msg: `prefab.json 沒有「${id}」`};
}

// 寫了 text：usage 要有 read 能力（如 sign）才讀得到、prefab 沒 zone＝點不到（警告）
export const isReadObj = (o) => o.props?.text != null && o.props.text !== '';
export function readIssue(o, prefabs, usages)
{
    const pf = isPrefabObj(o) ? prefabs?.[String(o.props.prefab)] : null;
    const usage = usageOf(o.type, pf);
    if (!capsOf(usage, usages).includes('read')) return {level: 'warn', msg: `寫了 text 但 usage「${usage ?? ''}」沒有閱讀能力（用 sign），讀不到`};
    if (pf && !pf.zone) return {level: 'warn', msg: `寫了 text 但 prefab「${o.props.prefab}」沒有 zone，點不到`};
    return null;
}

// 只站左右施作的物件（caps.js 的 side 'lr'，種植格）：佔格左右都站不了人（牆、出界、擋路的物件；不算角色）＝警告，遊戲裡碰不到
export const isSideObj = (o) => !!o.caps?.some(c => CAPS[c].side === 'lr');
export function sideIssue(o, d, grid = null)
{
    const tw = d.map.tilewidth, th = d.map.tileheight, {posG, grid: g} = placeObject(o);
    if (!g.w || !g.h) return null;
    grid ??= buildGrid(d.map, d.tilesets, d.objs);
    const f = footprint(posG, g, tw, th), ok = (x, y) => (grid[y]?.[x] ?? 0) > 0;
    for (let y = f.y0; y <= f.y1; y++) if (ok(f.x0 - 1, y) || ok(f.x1 + 1, y)) return null;
    return {level: 'warn', msg: `左右都站不了人（格 ${f.x0},${f.y0}），只能站左右施作，遊戲裡碰不到`};
}

// d＝navgrid 的 loadMap() 結果；回傳 [{level, oid（物件 id）, rid, tile, msg}]；grid 沒給就自己算（同路網：牆、物件佔住的格子＝0）
export function checkMapRoles(d, roles, grid = null)
{
    const out = [];
    const tw = d.map.tilewidth, th = d.map.tileheight;
    for (const o of d.objs)
    {
        if (!isRoleObj(o)) continue;
        const rid = String(o.props.id), {root} = placeOf(o, tw, th, roles[rid]);
        const tile = [Math.floor(root.x / tw), Math.floor(root.y / th)];
        const add = (level, msg) => out.push({level, oid: o.id, rid, tile, msg});
        for (const x of roleIssues(rid, roles)) add(x.level, x.msg);
        if (tile[0] < 0 || tile[1] < 0 || tile[0] >= d.map.width || tile[1] >= d.map.height) {add('error', `站在地圖外（格 ${tile.join(',')}）`); continue;}
        grid ??= buildGrid(d.map, d.tilesets, d.objs);
        // 大型角色看整個身體（grid 相對錨點），一隻一條
        const body = bodyTiles(tile[0], tile[1], bodyOf(roles[rid]?.grid, tw, th));
        const out_ = body.filter(([x, y]) => x < 0 || y < 0 || x >= d.map.width || y >= d.map.height);
        const wall = body.filter(([x, y]) => !out_.some(o => o[0] === x && o[1] === y) && grid[y][x] === 0);
        const at = (ts) => `格 ${ts.map(t => t.join(',')).join('、')}`;
        if (out_.length) add('warn', `身體超出地圖（${at(out_)}）`);
        else if (wall.length) add('warn', `站在擋住的格子（${at(wall)}）`);
    }
    return out;
}
