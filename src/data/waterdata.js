// Tiled 畫的水（湖泊、河流）的規則（純函式，docs/fishing.md「湖泊／河流」）：哪些格子是水、設定物件管哪一片、補魚；遊戲、scripts/maps.js、地圖分頁共用
import {decodeLayer, placeObject, footprint, bodyTiles} from './navgrid.js'
import {CAPS} from './caps.js'
import {DIRS, adjacentMap, edgeTiles, landing} from './edge.js'
import {keyOf, components} from './pooldata.js'
import {FLOW} from './flowdata.js'

export const isWaterObj = (o)=>o.type==='water';

const COUNT = 3, RESPAWN = 120;
const DAY = [6, 18];    // 白天的小時 [起, 迄)
export const LOOKS = ['speed', 'wave', 'shine'];

// 設定物件的屬性＋water.json 範本 → {fish, count, respawn, bury, flow?, speed?, wave?, shine?}；數字沒寫(Tiled 灰字 0)＝照範本，範本不存在＝null
//  0 照字面（count＝沒魚、LOOKS＝不動），只有 respawn 的 0 跟負數不合理、照範本（assignLakes() 警告）；LOOKS 都沒寫＝core/watersurf.js 的預設；flow＝往哪邊流出去，只有物件能寫
export function waterDef(props, waters)
{
    const tpl = waters?.[props.water];
    if(!tpl) {return null;}
    const own = (k)=>props[k] >= 0 ? props[k] : undefined;
    const look = Object.fromEntries(LOOKS.map(k=>[k, own(k) ?? tpl[k]]).filter(([, v])=>v!==undefined));
    return {...look, ...(props.flow in FLOW && {flow:props.flow}), fish:tpl.fish ?? [], count:own('count') ?? tpl.count ?? COUNT,
            respawn:props.respawn > 0 ? props.respawn : tpl.respawn ?? RESPAWN, bury:!!(props.bury ?? tpl.bury)};
}

// 每片水歸哪個設定物件：keys＝水格、objs＝[{id, tx, ty, props}]
//  回傳 {lakes:{id: waterDef＋name 範本名}, lakeOf:{水格 key: id}, issues:[{id, level, msg}]}；同一片水有兩個＝用第一個
export function assignLakes(keys, objs, waters)
{
    const lakes = {}, lakeOf = {}, issues = [], used = new Map();
    const comps = components(keys);
    for(const {id, tx, ty, props} of objs)
    {
        const add = (level, msg)=>issues.push({id, level, msg});
        const comp = comps.find(c=>c.includes(keyOf(tx, ty)));
        if(!comp) {add('warn', `水域設定不在水上（格 ${tx},${ty}）`); continue;}
        if(used.has(comp)) {add('warn', `這片水已經有設定（物件 ${used.get(comp)}），這個不算`); continue;}
        const def = waterDef(props, waters);
        if(!def) {add('error', props.water ? `water.json 沒有「${props.water}」` : '水域設定沒選範本（water）'); continue;}
        if(props.flow && !(props.flow in FLOW)) {add('warn', `流向「${props.flow}」只能是 ${Object.keys(FLOW).join('／')}，當成不流`);}
        if(props.respawn===0) {add('warn', '再生週期（respawn）要大於 0，照範本（不填＝照範本）');}
        for(const k of ['count', 'respawn', ...LOOKS]) {if(props[k] < 0) {add('warn', `${k} 不能是負數，照範本（不填＝照範本）`);}}
        used.set(comp, id);
        lakes[id] = {...def, name:props.water};
        comp.forEach(k=>{lakeOf[k] = id;});
    }
    return {lakes, lakeOf, issues};
}

// 船的體型(掌舵的人的 bb.tile)：佔格幾乘幾(單數)，人＝舵，在正中央
export function hullOf(pf, tile=32)
{
    const n = (v)=>Math.max(1, Math.round((v ?? tile)/tile)), tw = n(pf?.grid?.w), th = n(pf?.grid?.h);
    return {tw, th, ax:(tw - 1)/2, ay:(th - 1)/2, water:true};
}

// 從中央格 [tx,ty] 往外最多 far 格，第一個放得下整艘船(hull＝hullOf())的中央格；free(x,y)＝這格水能停
export function waterSpot([tx, ty], hull, far, free)
{
    const ok = (x, y)=>bodyTiles(x, y, hull).every(([a, b])=>free(a, b));
    for(let r=0; r<=far; r++)
        for(let y=ty-r; y<=ty+r; y++)
            for(let x=tx-r; x<=tx+r; x++) {if(Math.max(Math.abs(x-tx), Math.abs(y-ty))===r && ok(x, y)) {return [x, y];}}
    return null;
}

// 設定物件在哪一格（點＝點本身、有大小＝中心）
export const waterObjTile = (o, tw=32, th=32)=>[Math.floor((o.x + (o.width ?? 0)/2) / tw), Math.floor((o.y + (o.height ?? 0)/2) / th)];

// 地圖的水格 {key: 底下有沒有地面}：有 water 屬性的圖塊，上面再疊什麼（橋、裝飾）都還是水（同 Map._createGraph()）；covered／bridged＝收集上面疊了地面（till）／橋的水格
export function waterTiles(map, tilesets, {covered, bridged}={})
{
    const props = {}, tills = new Set(), decks = new Set();
    map.tilesets.forEach((ts, i)=>(tilesets[i]?.tiles ?? []).forEach(t=>{
        const on = (name)=>t.properties?.some(p=>p.name===name && p.value);
        if(on('water')) {props[ts.firstgid + t.id] = true;}
        if(on('till')) {tills.add(ts.firstgid + t.id);}
        if(on('bridge')) {decks.add(ts.firstgid + t.id);}
    }));
    const out = {};
    if(!Object.keys(props).length) {return out;}
    const ground = new Set();
    for(const layer of map.layers)
    {
        if(layer.type!=='tilelayer') {continue;}
        decodeLayer(layer).forEach((gid, i)=>{
            if(!gid) {return;}
            const k = keyOf(i % map.width, Math.floor(i / map.width));
            if(k in out)
            {
                if(tills.has(gid)) {covered?.add(k);}
                if(decks.has(gid)) {bridged?.add(k);}
            }
            else if(props[gid]) {out[k] = ground.has(k);}
            else {ground.add(k);}
        });
    }
    return out;
}

// 一張地圖的水域檢查：d＝navgrid 的 loadMap()；回傳 [{id（物件，整張圖的問題沒有）, level, msg}]
export function waterIssues(d, waters)
{
    const covered = new Set(), tiles = waterTiles(d.map, d.tilesets, {covered}), keys = Object.keys(tiles);
    const objs = d.objs.filter(isWaterObj).map(o=>{const [tx, ty] = waterObjTile(o, d.map.tilewidth, d.map.tileheight); return {id:o.id, tx, ty, props:o.props};});
    const out = assignLakes(keys, objs, waters).issues;
    for(const o of d.objs)
    {
        if(!o.caps?.some(c=>CAPS[c].on==='water')) {continue;}
        // 遊戲會把船對齊格子(com_boat)：先對齊中央那格再量整艘
        const {posG, grid} = placeObject(o), {tilewidth:tw, tileheight:th} = d.map, snap = (v, s)=>(Math.floor(v/s) + 0.5)*s;
        const f = footprint({x:snap(posG.x, tw), y:snap(posG.y, th)}, grid, tw, th), dry = [];
        for(let y=f.y0; y<=f.y1; y++) {for(let x=f.x0; x<=f.x1; x++) {if(!(keyOf(x, y) in tiles)) {dry.push(keyOf(x, y));}}}
        if(dry.length) {out.push({id:o.id, level:'warn', msg:`船不在水上（格 ${dry[0]}${dry.length > 1 ? ` 等 ${dry.length} 格` : ''}）`});}
    }
    const bare = keys.filter(k=>!tiles[k]);
    if(bare.length) {out.push({level:'warn', msg:`${bare.length} 格水底下沒有地面（如 ${bare[0]}），岸邊圓角、填平後會露出黑底；水要畫在地面上面的圖層`});}
    if(covered.size) {out.push({level:'warn', msg:`${covered.size} 格地面塗在水上（如 ${[...covered][0]}），還是會當成水；要做小島請擦掉水圖塊`});}
    return out;
}

// 邊界的水路(docs/boat.md)：這張圖邊界上的水格，划船出去落腳的那格在鄰圖不是水＝過不去；world＝main.world 的 maps、load(地圖名)＝navgrid 的 loadMap()
export async function edgeIssues(name, d, world, load)
{
    const cur = world.find(m=>m.fileName===`${name}.json`), out = [];
    if(!cur) {return out;}
    const open = ({map, tilesets})=>{
        const bridged = new Set(), tiles = waterTiles(map, tilesets, {bridged});
        return (x, y)=>keyOf(x, y) in tiles && !bridged.has(keyOf(x, y));
    };
    const here = open(d), {width:w, height:h, tilewidth:tw, tileheight:th} = d.map;
    for(const dir of DIRS)
    {
        const cells = edgeTiles(dir, w, h).slice(1, -1).filter(([x, y])=>here(x, y));
        const next = cells.length ? adjacentMap(world, cur, dir) : null;
        const to = next && await load(next.fileName.replace(/\.json$/, ''));
        if(!to) {continue;}
        const there = open(to);
        const bad = cells.map(c=>[c, landing(cur, next, dir, ...c, tw, th)]).filter(([, p])=>!there(...p));
        if(bad.length) {out.push({level:'warn', msg:`${bad.length} 格水流到「${next.fileName.replace(/\.json$/, '')}」，但對面不是水（如 ${bad[0][0]} → ${bad[0][1]}），船划不過去`});}
    }
    return out;
}

// water.json 本身：魚種要是 item.json 的魚
export function checkWaters(waters, items)
{
    const out = [];
    for(const [id, w] of Object.entries(waters))
    {
        for(const f of w.fish ?? [])
        {
            if(!items[f.id]?.fish) {out.push(`water.json ${id}：「${f.id}」不是 item.json 的魚（沒有 fish）`);}
            if(f.time && !['day', 'night'].includes(f.time)) {out.push(`water.json ${id}：time「${f.time}」只能是 day／night`);}
        }
        for(const k of LOOKS) {if(w[k]!==undefined && !(w[k] >= 0)) {out.push(`water.json ${id}：${k} 要是 0 以上的數字`);}}
        for(const k of ['count', 'respawn']) {if(w[k]!==undefined && !(w[k] > 0)) {out.push(`water.json ${id}：${k} 要大於 0`);}}
    }
    return out;
}

// 湖斷成好幾片時總條數照格數分（最大餘數法）：cells＝每片的格數；加起來不超過 count 也不超過格數
export function shareCount(count, cells)
{
    const sum = cells.reduce((s, n)=>s+n, 0), total = Math.min(count, sum);
    if(!sum) {return cells.map(()=>0);}
    const out = cells.map(n=>Math.floor(total*n/sum));
    const rest = cells.map((n, i)=>({i, r:total*n/sum - out[i]})).sort((a, b)=>b.r - a.r || a.i - b.i);
    for(let i=0, left=total - out.reduce((s, n)=>s+n, 0); i<left; i++) {out[rest[i].i]++;}
    return out;
}

// 照魚種表＋時間（總分鐘）抽一種；沒有這個時段的魚＝null
export function rollFish(list, t, rnd=Math.random)
{
    const h = Math.floor(t/60) % 24, now = h >= DAY[0] && h < DAY[1] ? 'day' : 'night';
    const pool = list.filter(f=>!f.time || f.time===now);
    let r = rnd() * pool.reduce((s, f)=>s + (f.w ?? 1), 0);
    for(const f of pool) {if((r -= f.w ?? 1) < 0) {return f.id;}}
    return pool[0]?.id ?? null;
}

// 補魚：整片共用一個倒數，不滿才倒數，每 respawn 分鐘補一條，滿了停；roll(t)＝那個時間抽到的魚（null＝這輪沒補到）
//  at＝這輪從哪個總分鐘開始（沒在倒數＝undefined）；回傳 {born:[id], at}
export function restock(n, cap, at, now, respawn, roll)
{
    const born = [];
    while(n < cap)
    {
        at ??= now;
        if(at + respawn > now) {return {born, at};}
        at += respawn;
        const id = roll(at);
        if(id) {born.push(id); n++;}
    }
    return {born, at:undefined};
}
