import Utility from '../core/utility.js'
import TileMap from '../core/tilemap.js'
import {astar, Graph} from '../core/astar.js'
import {GM} from '../core/setting.js'
import Record from '../infra/record.js'
import DB from '../data/db.js'
import {evalCond} from '../systems/script.js'
import {Npc} from '../roles/npc.js'
import Pickup from '../items/pickup.js'
import Point from '../items/point.js'
import Fixture from '../items/fixture.js'
import Remains from '../items/remains.js'
import Dummy from '../roles/dummy.js'
import {T,dlog} from '../core/debug.js'
import {playParticle} from '../core/particle.js'
import {objTypes} from '../data/caps.js'
import {footprint, bodyTiles, W_BRIDGE} from '../data/navgrid.js'
import {keyOf} from '../data/pooldata.js'
import {assignLakes, waterObjTile, isWaterObj, waterSpot} from '../data/waterdata.js'
import Pools from './pools.js'

const WATER_PREFAB = 'pool-dug';

// 不是 Fixture 的 class；其他(usage.json 的 key)都是 Fixture.of(type)
const OTHER_CLASS = {pickup:Pickup, npc:Npc, point:Point, remains:Remains, dummy:Dummy};


class Map
{
    // Tiled type／item.json device.type／存檔 runtime 的 type → class
    static classOf(type)
    {
        return OTHER_CLASS[type] ?? (DB.usage(type) ? Fixture.of(type) : undefined);
    }

    constructor(scene)
    {
        scene.map = this;
        this.scene = scene;
        //return this.createMap(scene, mapName, diagonal, weight);
    }

    get center() {return this._center;}
    get small() {return this._small;}
    get indoor() {return !!Utility.getProps({properties:this.map.properties}).indoor;}     // 地圖屬性 indoor＝室內

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _createTileLayer(map, tilesets)
    {
        map.layers.forEach((layer)=>{
            map.createLayer(layer.name, tilesets, 0, 0).setPipeline('Light2D');
        });
    }

    _createObjectLayer(scene, map, mapName)
    {
        scene.objects = [];
        map.objects.forEach((layer)=>{

            let qid;
            // @群組 layer：出現條件寫在 story.json 劇情線的 spawns，只在進地圖時判斷；
            // 群組名稱同時是存檔命名空間，改條件不會讓存檔對不上
            if(layer.name.startsWith('@'))
            {
                if(scene.sandbox) {return;}
                const group = layer.name.slice(1);
                if(!evalCond(DB.spawn(group) ?? 'false'))
                {
                    // 條件不成立，移除這個 layer 的存檔
                    Record.remove(mapName,group);
                    return;
                }
                qid = group;
            }

            // 將 id,qid 加到 properties
            layer.objects.forEach((obj)=>{
                if(!obj.properties){obj.properties=[]}
                obj.properties.push({name:'uid',type:'int',value:obj.id});
                if(qid) {obj.properties.push({name:'qid',type:'string',value:qid});}
                // 角色物件在 Tiled 一律是 npc，role.json 寫了 type(如木樁 dummy)就改建成那個 class
                if(obj.type==='npc')
                {
                    const rid = obj.properties.find(p=>p.name==='id')?.value;
                    const rt = DB.role(rid)?.type;
                    if(rt && OTHER_CLASS[rt]) {obj.type = rt;}
                }
            });

            const roleTypes = new Set(['npc', ...DB.roleIds().map(id=>DB.role(id).type).filter(t=>OTHER_CLASS[t])]);
            let objs = map.createFromObjects(layer.name,
                [...new Set([...objTypes(DB.usages()), ...roleTypes])].filter(type=>type!=='water').map(type=>({type, classType:Map.classOf(type)}))
                    .filter(c=>!(scene.sandbox && roleTypes.has(c.type))));   // sandbox 的角色只有場景分頁自己放的
            objs.forEach((obj) => {obj.init_prefab?.()});
            layer.objects.forEach((obj)=>this._objParticle(scene, obj, objs));
        });
    }

    // Tiled 物件的 particle 屬性(particle.json 的 id)：在物件中心＋px/py 一直噴；有建成 GameObject 就跟著它(被銷毀就停)，沒有(純裝飾的點)就固定在那裡，換地圖時清掉
    _objParticle(scene, obj, objs)
    {
        const {particle, px=0, py=0} = Utility.getProps(obj);
        if(!particle) {return;}
        const [w, h] = [obj.width ?? 0, obj.height ?? 0];
        const x = obj.x + w/2 + px;
        const y = (obj.gid ? obj.y - h/2 : obj.y + h/2) + py;   // tile 物件的 y 是底部
        const go = objs.find(o=>o.uid===obj.id);
        if(go && !go.active) {return;}   // 照存檔已經不在了(撿走、拆掉…)
        const opts = go ? {target:go, ox:x-go.x, oy:y-go.y} : {x, y};
        playParticle(scene, DB.particle(particle), opts);
    }

    // 地圖的 particle 屬性：環境粒子(下雨、落葉…)，跟著鏡頭；動態天氣以後再做
    _mapParticle(scene, map)
    {
        const {particle} = Utility.getProps({properties:map.properties});
        if(particle) {playParticle(scene, DB.particle(particle), {screen:true});}
    }

    _createGraph(map, diagonal=false, weight=1)
    {
        const rows = this.map.height, cols = this.map.width;
        const grid = [];
        const block = [];
        const till = [];
        for (let ty = 0; ty < rows; ty++)
        {
            let row = [];
            for (let tx = 0; tx < cols; tx++) {row.push(weight);}
            grid.push(row);
            block.push(new Array(cols).fill(0));
            till.push(new Array(cols).fill(false));
        }

        // tile 不可走(collide/weight=0)預設會擋視線，tile 的 block 屬性可明確覆寫
        // 可開墾＝最上層非空的 tile 有 till(圖層照 Tiled 順序由下往上，後面的蓋前面)
        // 水格＝有 water 的 tile：記下底下地面的值，最後把圖塊拿掉、還原地面，換成物件(_createWater)；sandbox 不換，照圖塊畫
        // 疊在水上的圖塊：那格還是水，圖塊一起拿掉改由水格畫——橋(tile 的 bridge)跟橋上面的＝橋面 decks，其他＝純裝飾 decor(屬性都不算)；不在水上＝一般地面
        const water = {};
        map.layers.forEach((layer)=>{
            map.setLayer(layer.name);
            map.forEachTile((tile)=>{
                if(tile && tile.index >= 0)
                {
                    const {x,y} = tile, k = keyOf(x,y);
                    const c = water[k];
                    if(c)
                    {
                        c.layers.push(layer.name);
                        if(!tile.properties?.water)
                        {
                            const {name, firstgid, total} = tile.tileset;
                            (tile.properties?.bridge || c.decks.length ? c.decks : c.decor)
                                .push({key:name, frame:total > 1 ? tile.index - firstgid : undefined, flipX:tile.flipX, flipY:tile.flipY, rotation:tile.rotation});
                        }
                    }
                    else if(tile.properties?.water && !this.scene.sandbox) {water[k] = {x, y, layers:[layer.name], w:grid[y][x], b:block[y][x], t:till[y][x], decks:[], decor:[]};}
                    till[y][x] = !!tile.properties?.till;
                }
                //let p = tile.tileset?.tileProperties[tile.index-1];
                let p = tile?.properties;
                if(p)
                {
                    if(p.collide) {grid[tile.y][tile.x]=0;}
                    else if(p.bridge || p.weight!=undefined) {grid[tile.y][tile.x]=p.weight ?? W_BRIDGE;}
                    const blk = p.block ?? (p.collide ? true : p.bridge ? false : p.weight!=undefined ? p.weight===0 : undefined);
                    if(blk!==undefined) {block[tile.y][tile.x] = blk ? 1 : 0;}
                }
            });
        });

        for(const {x, y, layers, w, b, t} of Object.values(water))
        {
            layers.forEach(l=>map.removeTileAt(x, y, true, false, l));
            grid[y][x] = w;
            block[y][x] = b;
            till[y][x] = t;
        }
        this._water = water;

        this.graph = new Graph(grid, {diagonal, solid:n=>this._solid(n.y, n.x)});
        this.blockGrid = block;
        this.tillGrid = till;
    }

    // Tiled 畫的水(docs/fishing.md「湖泊／河流」)：每格建成跟挖的水池一樣的水格，type water 的設定物件決定那片水的魚、能不能填平
    _createWater(scene, map, mapName)
    {
        const keys = Object.keys(this._water);
        if(!keys.length) {return;}
        const objs = map.objects.filter(l=>!l.name.startsWith('@')).flatMap(l=>l.objects).filter(isWaterObj).map(o=>{
            const [tx, ty] = waterObjTile(o, map.tileWidth, map.tileHeight);
            return {id:o.id, tx, ty, props:Utility.getProps(o)};
        });
        const {lakes, lakeOf, issues} = assignLakes(keys, objs, DB.waters());
        issues.forEach(i=>dlog(T.WARN)(`[water] ${mapName} 物件 ${i.id}：${i.msg}`));
        const pools = Pools.of(scene), cls = Map.classOf('pool');
        const saved = pools.initWater(lakes, lakeOf);
        for(const k of keys)
        {
            const {decks, decor} = this._water[k];
            if(decks.length) {pools.gone.delete(k);}       // 填平之後地圖才加了橋：照地圖的
            if(pools.gone.has(k)) {continue;}
            const p = this.tileToWorld(...k.split(',').map(Number));
            new cls(scene, p.x, p.y - map.tH_half).init_water({prefab:WATER_PREFAB, lake:lakeOf[k], data:saved[k], decks, decor});
        }
    }

    // 體型圖：每格＝身體左下格放在這裡時，整個身體(往右 tw、往上 th)的最大 weight，有牆或出界＝0
    _bodyWeight(tx, ty, tw, th)
    {
        const rows = this.map.height, cols = this.map.width;
        let maxW = 0;
        for (let dy = 0; dy < th; dy++)
        {
            for (let dx = 0; dx < tw; dx++)
            {
                const ny = ty-dy, nx = tx+dx;
                if (ny<0 || ny>=rows || nx<0 || nx>=cols) {return 0;}
                const w = this.graph.grid[ny][nx].weight;
                if (w===0) {return 0;}
                if (w>maxW) {maxW=w;}
            }
        }
        return maxW;
    }

    // 斜走的側格算不算阻擋：走不進去的地形、固定物件(關著的門也是)才算，角色不算(docs/anchor.md「斜走」)
    _solid(tx, ty)
    {
        const w = this._staticWeight(tx, ty);
        return w<=0 || w>=GM.W.BLOCK;
    }

    // 往斜的隔壁格走一步會不會削過牆角(體型 tile，整個身體都算)；不是斜的一格＝可以
    canStep(from, to, tile)
    {
        const [x0,y0] = this.worldToTile(from.x, from.y), [x1,y1] = this.worldToTile(to.x, to.y);
        const dx = x1-x0, dy = y1-y0;
        if(Math.abs(dx)!==1 || Math.abs(dy)!==1) {return true;}
        const graph = this._graphOf(tile), [bx,by] = this._base(x0, y0, tile);
        const node = graph.grid[by]?.[bx];
        return !!node && !graph.cutsCorner(node, dy, dx);       // 注意:node.x/y 位置要對調
    }

    _createGraphExt(tw, th)
    {
        const rows = this.map.height, cols = this.map.width;
        const grid = [];
        for (let ty = 0; ty < rows; ty++)
        {
            const row = [];
            for (let tx = 0; tx < cols; tx++) {row.push(this._bodyWeight(tx, ty, tw, th));}
            grid.push(row);
        }
        const solid = (n)=>bodyTiles(n.y, n.x, {tw, th}).some(([x,y])=>this._solid(x, y));
        const graph = new Graph(grid, {diagonal:this._diagonal, solid});
        graph.tw = tw;
        graph.th = th;
        return graph;
    }

    // 體型圖用到才建(從當下的 1x1 算)；只照尺寸分，錨點偏移(ax,ay)在 _base() 換算
    _graphOf({tw=1, th=1, water=false, deck=false}={})
    {
        const key = `${tw}x${th}`;
        if(water) {return this._ferry[key] ??= this._createFerry(tw, th);}
        if(tw===1 && th===1) {return deck && this.ships.size ? this._deckGraph() : this.graph;}
        return this.graphExt[key] ??= this._createGraphExt(tw, th);
    }

    //------------------------------------------------------
    //  水面(docs/boat.md)：船上的角色體型帶 water:true，尋路、站位改看水面圖；
    //  水上的東西(船、船上的玩家)佔的格子記在 _afloat，不進 graph(水格 0 加上去會變成走得進去)
    //  小船(1×1)的圖含陸地：划到岸邊直接走上去；大船的圖只有水，每格＝船身左下格放在這裡時整艘的最大 weight
    //------------------------------------------------------
    _createFerry(tw, th)
    {
        const rows = this.map.height, cols = this.map.width;
        const grid = Array.from({length:rows}, (_, ty)=>Array.from({length:cols}, (_, tx)=>this._ferryWeight(tx, ty, tw, th)));
        const wall = (x, y)=>!this.isWater(x, y) || (this._moored[keyOf(x, y)] ?? 0)>=GM.W.BLOCK;
        // 斜走：在水上＝岸、橋、停著的船擋；在岸上照陸地的
        const solid = (n, from)=>this.isWater(from.y, from.x) ? bodyTiles(n.y, n.x, {tw, th}).some(([x, y])=>wall(x, y)) : this._solid(n.y, n.x);
        const graph = new Graph(grid, {diagonal:this._diagonal, solid});
        graph.tw = tw;
        graph.th = th;
        if(tw>1 || th>1) {return graph;}
        const around = graph.neighbors;
        // 上下船：上岸只能上下左右；岸上不能自己走回水裡(船已經留在岸邊了)
        graph.neighbors = (n)=>{
            const wet = (c)=>this.isWater(c.y, c.x), from = wet(n);
            return around.call(graph, n).filter(c=>wet(c) ? from : !from || c.x===n.x || c.y===n.y);
        };
        return graph;
    }

    _ferryWeight(tx, ty, tw=1, th=1)
    {
        const w = (x, y)=>GM.W.EMPTY + (this._afloat[keyOf(x, y)] ?? 0);
        if(tw===1 && th===1) {return this.isWater(tx,ty) ? w(tx, ty) : this.graph.grid[ty][tx].weight;}
        const ts = bodyTiles(tx, ty, {tw, th});
        return ts.every(([x, y])=>this.isWater(x, y)) ? Math.max(...ts.map(([x, y])=>w(x, y))) : 0;
    }

    _updateFerry(tx,ty)
    {
        for(const g of Object.values(this._ferry))
        {
            for(const [x, y] of bodyTiles(tx, ty, {tw:g.tw, th:g.th, ax:g.tw-1, ay:g.th-1}))
                if(this.isInside(x, y)) {g.grid[y][x].weight = this._ferryWeight(x, y, g.tw, g.th);}
        }
    }

    //------------------------------------------------------
    //  大船的甲板(docs/boat.md)：只有體型帶 deck:true 的(玩家)走得上去，其他角色的圖裡那裡還是水
    //------------------------------------------------------
    // 甲板跨過這格的大船，沒有＝undefined
    deckAt(tx,ty) {return this.ships.size ? [...this.ships].find(s=>s.deckIndex(tx,ty)>=0) : undefined;}

    // 地面＋每艘大船的甲板；船動過、轉過就重建
    _deckGraph()
    {
        const decks = [...this.ships].flatMap(s=>s.deckCells()).filter(([x, y])=>this.isInside(x, y)), sig = decks.join(' ');
        if(this._deck?.sig===sig) {return this._deck;}
        const on = new Set(decks.map(([x, y])=>keyOf(x, y)));
        const grid = this.graph.grid.map((row, ty)=>row.map((n, tx)=>on.has(keyOf(tx, ty)) ? GM.W.EMPTY : n.weight));
        this._deck = new Graph(grid, {diagonal:this._diagonal, solid:n=>!on.has(keyOf(n.y, n.x)) && this._solid(n.y, n.x)});
        this._deck.sig = sig;
        this._deck.on = on;
        return this._deck;
    }

    // 這格現在是不是划得過去的水(蓋了橋的不算)
    isWater(tx,ty) {return !!this._wet[keyOf(tx,ty)];}

    // 曾經是水的格子(含蓋了橋的)
    wasWater(tx,ty) {return keyOf(tx,ty) in this._wet;}

    setWater(tx,ty,on)
    {
        this._wet[keyOf(tx,ty)] = on;
        this._updateFerry(tx,ty);
    }

    // 水面上有船
    waterTaken(tx,ty) {return (this._afloat[keyOf(tx,ty)] ?? 0)>=GM.W.BLOCK;}

    // 離 [tx,ty] 最近、停得下整艘船(hull)的中央格，far 格內沒有＝null
    waterSpot(at, hull, far) {return waterSpot(at, hull, far, (x,y)=>this.isWater(x,y) && !this.waterTaken(x,y));}

    // 同 updateGrid()，水上的東西用
    occupy(p,weight,{w,h},{role=false}={})
    {
        this.gridTiles(p,{w,h}).forEach(([tx,ty])=>{
            if(!this.isInside(tx,ty)) {return;}
            const k = keyOf(tx,ty);
            this._afloat[k] = (this._afloat[k] ?? 0) + weight;
            if(!role) {this._moored[k] = (this._moored[k] ?? 0) + weight;}
            this._updateFerry(tx,ty);
        });
    }

    // 從 from 走得到的格子裡，離起點步數最少又符合 ok(世界座標) 的那一格(不算起點)；整個身體站得下、不穿過別的角色，最多找 limit 格
    nearest(from, tile, ok, limit=600)
    {
        const graph = this._graphOf(tile), {ax=0, ay=0} = tile ?? {};
        const [bx,by] = this._base(...this.worldToTile(from.x,from.y), tile);
        const start = graph.grid[by]?.[bx];
        if(!start) {return null;}
        const seen = new Set([start]), queue = [start];
        for(let i=0; i<queue.length && i<limit; i++)
        {
            const n = queue[i], p = this.tileToWorld(n.y+ax, n.x-ay);
            if(i && ok(p)) {return p;}
            for(const c of graph.neighbors(n))
            {
                if(seen.has(c) || c.weight<=0 || c.weight>=GM.W.BLOCK) {continue;}
                seen.add(c);
                queue.push(c);
            }
        }
        return null;
    }

    // 錨點格 → 身體左下格(體型圖的格子)
    _base(tx, ty, {ax=0, ay=0}={}) {return [tx-ax, ty+ay];}

    // 身體會蓋到 ep 那格的所有錨點位置(錨點剛好在 ep 的排第一個)
    coverEps(ep, {tw=1, th=1, ax=0, ay=0}={})
    {
        const [ex,ey] = this.worldToTile(ep.x, ep.y);
        const eps = [this.tileToWorld(ex,ey)];
        for(let ty=ey-ay; ty<=ey-ay+th-1; ty++)
            for(let tx=ex+ax-tw+1; tx<=ex+ax; tx++)
                if(tx!==ex || ty!==ey) {eps.push(this.tileToWorld(tx,ty));}
        return eps;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    async createMap(mapName, diagonal, weight)
    {
        const scene = this.scene;

        // 1) 載入 tilemap 所需許的資料
        await TileMap.load(scene, mapName);

        // 2) 產生 tilemap
        const map = scene.make.tilemap({key: mapName});
        map.tW_half = map.tileWidth*0.5;
        map.tH_half = map.tileHeight*0.5;
        map.tW_p45 = map.tileWidth*0.45;
        map.tH_p45 = map.tileHeight*0.45;
        this._diagonal = diagonal;
        this._center = {x:map.widthInPixels/2, y:map.heightInPixels/2};
        this._small = map.widthInPixels<GM.w && map.heightInPixels<GM.h;
        this.map = map;
        GM.map = map;

        // 3) 取得 tilesets 
        const tilesets = TileMap.getTilesets(scene, map, mapName)

        // 4) 繪製 tilelayer
        this._createTileLayer(map, tilesets);

        // 5) 產生 graphs
        this._createGraph(map, diagonal, weight);
        this.graphExt = {};
        this._wet = {};         // 水格 key → 現在是不是水(com_pool 登記)
        this._afloat = {};      // 水格 key → 水上的東西佔的 weight
        this._moored = {};      // 同 _afloat，不含角色(停著的船)
        this._ferry = {};       // 水面圖 '寬x高' → Graph，第一次用到才建
        this._deck = null;      // 含甲板的圖
        this.ships = new Set(); // 有甲板的船(com_boat 登記)

        // 6) 繪製 object layer
        this._createObjectLayer(scene, map, mapName);
        this._createWater(scene, map, mapName);
        this._mapParticle(scene, map);
    }
    
    getPath(sp, eps, tile)
    {
        let bestPath;
        eps = Array.isArray(eps) ? eps : [eps];
        eps.forEach((ep,i)=>{
            const path = this.calcPath(sp,ep,tile);
            if(path)
            {
                if(!bestPath) {bestPath=path;}
                else if(path.state>0 && path.cost<bestPath.cost) {bestPath=path}
            }
        })
        return bestPath;
    }

    calcPath(sp, ep, tile)
    {
        const map = this.map;

        const [ex,ey] = this.worldToTile(ep.x, ep.y);
        const ept = this.tileToWorld(ex,ey);

        // 錨點格換成身體左下格，在體型圖上走；路點再換回錨點
        const [bex,bey] = this._base(ex, ey, tile);
        const [bsx,bsy] = this._base(...this.worldToTile(sp.x, sp.y), tile);
        const inside = (x,y)=>x>=0 && x<map.width && y>=0 && y<map.height;

        // 1. 終點 超出 map 範圍，(隱藏框框)
        if(!inside(bex,bey)) {return;}
        if(!inside(bsx,bsy)) {return {state:GM.PATH.NONE, ep:ept, cost:Infinity};}

        // 2.
        const graph = this._graphOf(tile);
        const end   = graph.grid[bey][bex];
        const start = graph.grid[bsy][bsx];
        const {ax=0, ay=0} = tile ?? {};

        if(end.weight===0)   // 終點為不可通過的點，(顯示紅色框框)
        {
            return {state:GM.PATH.NONE, ep:ept, cost:Infinity}
        }
        else if(start===end) // 起點 = 終點
        {
            return {state:GM.PATH.OK, ep:ept, pts:[], cost:0}
        }
        else
        {
            const result = astar.search(graph, start, end);
            const len = result.length;
            if(len===0)  // 找不到路徑，(顯示紅色框框)
            {
                return {state:GM.PATH.NONE, ep:ept, cost:Infinity}
            }
            else
            {
                const pts = result.map((node)=>this.tileToWorld(node.y+ax,node.x-ay)); //注意:node.x/y位置要對調
                // 如果到達目的地之前的 g >= W_BLOCK，代表有非牆壁的阻擋物(如:人、門)
                const block = len>=2 && result.at(-2).g>=GM.W.BLOCK;
                const state = block ? GM.PATH.BLK : GM.PATH.OK;
                const cost = result.at(-1).g;   // 用於判斷最佳路徑
                // if(act&&act!==GM.ENTER) {pts.pop();}
                return {state:state, ep:ept, pts:pts, cost:cost}
            }
        }
    }

    stepMove(from,h,v)
    {
        let to = {x:from.x+h*this.map.tileWidth, y:from.y+v*this.map.tileHeight};
        let w = this.getWeight(to);
        debug('w',w)
        if(w==1){return {state:1, pt:to, path:[to]};}
        else {return {state:-1, pt:to};}
    }

    getValidPoint_old(p, {th=GM.W.BLOCK,
                        random=false,
                        includeP=true}={})
    {
        const lut = [   {x:-1,y:-1}, {x:0,y:-1}, {x:1,y:-1},
                        {x:-1,y:0}, {x:1,y:0},
                        {x:-1,y:1}, {x:0,y:1}, {x:1,y:1} ]

        const [tx,ty] = this.worldToTile(p.x, p.y)

        // 檢查P點(中心點)
        if(includeP)
        {
            const w=this.getWeightByTile(tx,ty);
            if(w>0 && w<th) {return p;}
        }

        // 檢查P周圍的點
        let r = random ? Phaser.Math.Between(0,lut.length-1) : 1;
        for(let i=0;i<lut.length;i++)
        {
            const nx = tx + lut[r].x;
            const ny = ty + lut[r].y;
            const w=this.getWeightByTile(nx,ny);
            if(w>0 && w<=th)
            {
                let p = this.tileToWorld(nx,ny);
                let dx = random ? Phaser.Math.Between(0, this.map.tW_p45) : 0;
                let dy = random ? Phaser.Math.Between(0, this.map.tH_p45) : 0;
                return {x:p.x+dx, y:p.y+dy}
            }

            if(++r>=lut.length) {r=0;}
        }

        return p;
    }

    flee(p,s,tile={tw:1,th:1})
    {
        const [tx,ty] = this.worldToTile(p.x, p.y)

        const lut={
            'lt':[{x:-1,y:-1},{x:-1,y:0},{x:0,y:-1}],
            'rt':[{x:1,y:-1},{x:1,y:0},{x:0,y:-1}],
            'lb':[{x:-1,y:1},{x:-1,y:0},{x:0,y:1}],
            'rb':[{x:1,y:1},{x:1,y:0},{x:0,y:1}],
            'l':[{x:-1,y:0},{x:-1,y:1},{x:-1,y:-1},{x:0,y:1},{x:0,y:-1}],
            'r':[{x:1,y:0},{x:1,y:1},{x:1,y:-1},{x:0,y:1},{x:0,y:-1}],
            't':[{x:0,y:-1},{x:-1,y:-1},{x:1,y:-1},{x:-1,y:0},{x:1,y:0}],
            'b':[{x:0,y:1},{x:-1,y:1},{x:1,y:1},{x:-1,y:0},{x:1,y:0}]
        }

        const key = (p.x>s.x?'r':p.x<s.x?'l':'')+
                    (p.y>s.y?'b':p.y<s.y?'t':'');

        dlog(T.MAP)(p,s,key)
        const tbl = lut[key];

        const d = tbl.find(d=>this.getWeightByTile(tx+d.x,ty+d.y,tile)>0 && this.canStep(p, this.tileToWorld(tx+d.x,ty+d.y), tile));
        if(d)
        {
            return this.tileToWorld(tx+d.x,ty+d.y)
        }

        return null;
    }

    // tile＝體型(bb.tile)：整個身體的最大 weight 要在 (0, th]
    getValidPoint(p, {th=GM.W.BLOCK,
                        random=false,
                        includeP=true,
                        returnnull=false,
                        tile}={})
    {
        const isValid=(g)=>{
            const w=this.getWeightByTile(g.x,g.y,tile);
            return w>0 && w<=th;
        }

        const [tx,ty] = this.worldToTile(p.x, p.y)
        const t={x:tx,y:ty}


        // 檢查P點(中心點)
        if(includeP&&isValid(t)) {return p;}

        const c = random ? Utility.findRandomFreeCellByRings(t, isValid)
                        : Utility.findFreeByRings(t, isValid);

        if(c) {return this.tileToWorld(c.x,c.y);}

        return returnnull ? null : p;
    }

    // 在 go 佔格外面那一圈(含斜角)隨機一格空地掉一個地上的道具(content＝{id,count,...})，都不能放＝掉在原位；
    // 不能拿錨點換格子：錨點在底邊的物件(礦石、樹)會換到下面那格。com 不直接 new 地圖物件，走 ctx.dropItem()
    dropItem(go, content)
    {
        const from = go.pos, ship = go.carrier;
        const isFree = ([tx,ty])=>{const w = this.getWeightByTile(tx, ty); return w>0 && w<=GM.W.EMPTY;};
        let cells = this.ringEps(go.footprint(), null, {diag:true}).filter(isFree);
        if(!cells.length && ship)       // 在船上：浮在船邊的水面，不然會被壓在船底
        {
            const far = ([tx,ty])=>{const p = this.tileToWorld(tx,ty); return Math.hypot(p.x-from.x, p.y-from.y);};
            cells = this.ringEps(ship.footprint()).filter(([tx,ty])=>this.isWater(tx,ty) && !this.waterTaken(tx,ty)).sort((a,b)=>far(a)-far(b)).slice(0,1);
        }
        const c = cells[Math.floor(Math.random()*cells.length)];
        const at = c ? this.tileToWorld(c[0], c[1]) : from;
        const cls = Map.classOf('pickup');
        return new cls(this.scene, from.x, from.y-32).init_runtime(content).falling(at);
    }

    // 身體(體型 tile)貼著格子範圍 rect({x0,y0,x1,y1}) 時，錨點可以放的格子 [[tx,ty],…]：上下左右貼邊，diag＝再加四個斜角，side:'lr'＝只有左右
    ringEps(rect, tile, {diag=false, side=null}={})
    {
        const {x0,y0,x1,y1} = rect;
        const {tw=1, th=1, ax=0, ay=0} = tile ?? {};
        const out = [];
        const push = (bx,by)=>out.push([bx+ax, by-ay]);      // 身體左下格 → 錨點格
        for (let by = y0; by <= y1+th-1; by++) {push(x0-tw, by); push(x1+1, by);}
        if(side==='lr') {return out;}
        for (let bx = x0-tw+1; bx <= x1; bx++) {push(bx, y0-1); push(bx, y1+th);}
        if(diag) {push(x0-tw, y0-1); push(x1+1, y0-1); push(x0-tw, y1+th); push(x1+1, y1+th);}
        return out;
    }

    // mover 靠近 rect(目標佔的格子範圍)時，錨點的候選位置(世界座標)；整個身體站不下(有牆／出界)的不列；side 同 ringEps
    getApproachEps(rect, moverTile, {side=null}={})
    {
        return this.ringEps(rect, moverTile, {side})
            .filter(([tx,ty])=>this.getWeightByTile(tx, ty, moverTile)>0)
            .map(([tx,ty])=>this.tileToWorld(tx, ty));
    }

    tileToWorld(tx,ty)
    {
        return {x:tx*this.map.tileWidth+this.map.tW_half, y:ty*this.map.tileHeight+this.map.tH_half}
    }

    worldToTile(x,y)
    {
        return [this.map.worldToTileX(x), this.map.worldToTileY(y)];
    }

    getPt(p)    // get center of tile
    {
        let [tx,ty]=this.worldToTile(p.x,p.y);
        return this.tileToWorld(tx,ty);
    }

    // grid(中心 p、寬高 w,h) 佔的格子範圍 {x0,y0,x1,y1}(含)，規則在 navgrid.js 的 footprint()
    footprint(p,{w,h})
    {
        return footprint(p, {w,h}, this.map.tileWidth, this.map.tileHeight);
    }

    // grid(中心 p、寬高 w,h) 登記 weight 時佔用的 tiles
    gridTiles(p,{w,h})
    {
        const {x0,y0,x1,y1} = this.footprint(p,{w,h});
        const tiles = [];
        for(let tx=x0;tx<=x1;tx++)
        {
            for(let ty=y0;ty<=y1;ty++) {tiles.push([tx,ty]);}
        }
        return tiles;
    }

    // role＝角色佔的：另外記一份，斜走跟施作判斷不算角色
    updateGrid(p,weight,{w,h},{role=false}={})
    {
        this.gridTiles(p,{w,h}).forEach(([tx,ty])=>{
            if(!this.isInside(tx,ty)) {return;}
            const n = this.graph.grid[ty][tx];
            n.weight += weight;
            if(role) {n.role = (n.role ?? 0) + weight;}
            this._updateGridExt(tx,ty);
        });
    }

    _updateGridExt(tx,ty)
    {
        const gExt = this.graphExt;
        for(let key in gExt)
        {
            this._setGridExt(gExt[key],tx,ty);
        }
        this._updateFerry(tx,ty);
        if(this._deck && !this._deck.on.has(keyOf(tx,ty))) {this._deck.grid[ty][tx].weight = this.graph.grid[ty][tx].weight;}
    }

    // (tx,ty) 變了：身體會蓋到它的左下格(往左 tw-1、往下 th-1)都重算
    _setGridExt(graph,tx,ty)
    {
        const tw=graph.tw, th=graph.th;
        for (let by = ty; by<=ty+th-1; by++)
        {
            for (let bx = tx-(tw-1); bx<=tx; bx++)
            {
                if (!this.isInside(bx,by)) continue;
                graph.grid[by][bx].weight = this._bodyWeight(bx, by, tw, th);
            }
        }
    }

    isTouch(c,w,h,p)
    {
        let min = {x:c.x-w/2-this.map.tW_half, y:c.y-h/2-this.map.tH_half};
        let max = {x:c.x+w/2+this.map.tW_half, y:c.y+h/2+this.map.tH_half};
        return p.x>=min.x && p.x<=max.x && p.y>=min.y && p.y<=max.y;
    }

    isWalkable(p,w=GM.W.BLOCK)
    {
        let [tx,ty] = this.worldToTile(p.x,p.y)
        return this.graph.grid[ty][tx].weight<w;
    }

    isInside(tx,ty)
    {
        return !(tx<0||tx>=this.map.width||ty<0||ty>=this.map.height);
    }

    updateBlock(p,cnt,{w,h})
    {
        this.gridTiles(p,{w,h}).forEach(([tx,ty])=>{
            if(this.isInside(tx,ty)) {this.blockGrid[ty][tx] += cnt;}
        });
    }

    isBlocked(tx,ty)
    {
        return !this.isInside(tx,ty) || this.blockGrid[ty][tx]>0;
    }

    // 地面區域(火牆)可生成的格子：可走且不擋
    isOpenGround(tx,ty)
    {
        return this.getWeightByTile(tx,ty)>0 && !this.isBlocked(tx,ty);
    }

    // 看得到地面的格子(隕石坑)：走得過去、沒有固定物件擋著、不是水(蓋了橋的也不算)；站著角色沒關係
    isBareGround(tx,ty)
    {
        return !this._solid(tx,ty) && !this.isBlocked(tx,ty) && !this.wasWater(tx,ty);
    }

    canPlaceZoneCell(p, block=false)
    {
        return block ? this.isStandable(p) : this.isOpenGround(...this.worldToTile(p.x,p.y));
    }

    // 可以開墾(docs/farming.md「開墾」)：最上層 tile 有 till、沒被物件／角色佔(weight 跟空地一樣)、不擋、左右站得了人
    canTill(p)
    {
        const [tx,ty] = this.worldToTile(p.x,p.y);
        return this._softGround(tx,ty) && this.hasSide(tx,ty);
    }

    _softGround(tx,ty)
    {
        return !!this.tillGrid?.[ty]?.[tx] && this.getWeightByTile(tx,ty)===GM.W.EMPTY && !this.isBlocked(tx,ty);
    }

    // 可以挖水池(docs/fishing.md「挖水池」)：同開墾的地、四周站得了人、地上沒有道具；離地圖邊 2 格內不行(從鄰圖走過來會落在邊界內側那格)
    canDig(p)
    {
        const [tx,ty] = this.worldToTile(p.x,p.y);
        if(tx<2 || ty<2 || tx>=this.map.width-2 || ty>=this.map.height-2) {return false;}
        return this._softGround(tx,ty) && this.hasSide(tx,ty,{around:true}) && !this.hasDrop(tx,ty);
    }

    // 這格地上有沒有道具、屍體
    hasDrop(tx,ty)
    {
        return Object.values(this.scene.gos).some(go=>{const [x,y] = this.worldToTile(go.x,go.y); return go.isDrop && x===tx && y===ty;});
    }

    // 不算角色的權重(地形＋固定物件)：判斷能不能施作，不受路過的角色(或玩家自己)影響
    _staticWeight(tx,ty)
    {
        return this.isInside(tx,ty) ? this.graph.grid[ty][tx].weight - (this.graph.grid[ty][tx].role ?? 0) : -1;
    }

    // 1×1 格子(tx,ty)左右至少一邊站得了人(不算角色)：side 'lr' 的物件(種植格)才能開墾／放在這；around＝上下也算
    hasSide(tx,ty,{around=false}={})
    {
        return [[tx-1,ty], [tx+1,ty], ...(around ? [[tx,ty-1], [tx,ty+1]] : [])]
            .some(([x,y])=>{const w = this._staticWeight(x,y); return w>0 && w<GM.W.BLOCK && !this.isBlocked(x,y);});
    }

    // 執行期建一個地圖物件(uid -1、跟著 runtime 存檔)；type＝Tiled type／usage，obj＝init_runtime 的參數
    addRuntime(type, x, y, obj)
    {
        const cls = Map.classOf(type);
        return cls ? new cls(this.scene, x, y).init_runtime(obj) : null;
    }

    // 角色可以站上去：可走、不擋，且沒被角色/物件佔用(角色 weight=BLOCK)；tile＝體型，p＝錨點，身體每一格都要；自己佔的格子呼叫端先 removeWeight；船上的(tile.water)只能是沒有船的水面；tile.deck＝甲板也算
    isStandable(p, tile)
    {
        const [tx,ty] = this.worldToTile(p.x,p.y);
        if(tile?.water) {return bodyTiles(tx, ty, tile).every(([x,y])=>this.isWater(x,y) && !this.waterTaken(x,y));}
        if(tile?.deck && this.deckAt(tx,ty)) {return true;}
        return bodyTiles(tx, ty, tile).every(([x,y])=>this.isOpenGround(x,y) && this.getWeightByTile(x,y)<GM.W.BLOCK);
    }

    // 視線判定：supercover 走過 from→to 經過的格子(起終點不檢查)，isBlocked(地圖外/牆/isBlock 物件) 就擋；
    // 剛好穿過角點時，兩側都擋才算擋；roles:true 時活著的角色也會擋；walk:true 時站不上去的格子(桌子等)也會擋(tile＝誰要走)；
    // corner:true＝身體真的要走這條線(衝刺)：穿過角點時同斜走，一側擋就不行
    los(from, to, {roles=true, walk=false, corner=false, tile, onBlock}={})
    {
        const [x0,y0] = this.worldToTile(from.x, from.y);
        const [x1,y1] = this.worldToTile(to.x, to.y);

        // 角色佔的每一格都擋；身體蓋到起點或終點的(自己、目標)整隻不擋
        const occ = new Set();
        if(roles)
        {
            this.scene.roles.forEach(role=>{
                if(!role.isAlive) {return;}
                const ts = role.tiles?.() ?? [this.worldToTile(role.pos.x, role.pos.y)];
                if(ts.some(([tx,ty])=>(tx===x0 && ty===y0) || (tx===x1 && ty===y1))) {return;}
                ts.forEach(([tx,ty])=>occ.add(`${tx},${ty}`));
            });
        }
        const blocked = (tx,ty)=>this.isBlocked(tx,ty) || occ.has(`${tx},${ty}`) ||
                                 (walk && !this.isStandable(this.tileToWorld(tx,ty), tile?.water || tile?.deck ? tile : undefined));

        const dx = Math.abs(x1-x0), dy = Math.abs(y1-y0);
        const sx = Math.sign(x1-x0), sy = Math.sign(y1-y0);
        let x=x0, y=y0, ix=0, iy=0;
        while(ix<dx || iy<dy)
        {
            const d = (1+2*ix)*dy - (1+2*iy)*dx;
            if(d===0)
            {
                if(blocked(x+sx,y) && blocked(x,y+sy)) {onBlock?.(this.tileToWorld(x+sx,y)); return false;}
                if(corner && !this.canStep(this.tileToWorld(x,y), this.tileToWorld(x+sx,y+sy), tile)) {return false;}
                x+=sx; y+=sy; ix++; iy++;
            }
            else if(d<0) {x+=sx; ix++;}
            else {y+=sy; iy++;}
            if((x!==x1 || y!==y1) && blocked(x,y)) {onBlock?.(this.tileToWorld(x,y)); return false;}
        }
        return true;
    }

    projectileImpact(from, to)
    {
        let impact;
        this.los(from, to, {roles:false, onBlock:p=>{impact=p;}});
        if(impact) {return impact;}
        return this.isBlocked(...this.worldToTile(to.x,to.y)) ? to : null;
    }

    // isNearby(a,b)
    // {
    //     let [tx_a,ty_a] = this.worldToTile(a.x,a.y);
    //     let [tx_b,ty_b] = this.worldToTile(b.x,b.y);
    //     let dx = Math.abs(tx_a-tx_b);
    //     let dy = Math.abs(ty_a-ty_b);
    //     return this._diagonal ? dx<=1 && dy<=1 : dx<=1 && dy==0 || dx==0 && dy<=1;
    //     // return dx<=1 && dy==0 || dx==0 && dy<=1;
    // }

    // isNearby(a,b)
    // {
    //     let tw = this.map.tileWidth;
    //     let th = this.map.tileHeight;
    //     let dx = Math.abs(a.x-b.x);
    //     let dy = Math.abs(a.y-b.y);
    //     return dx<=tw && dy<=th;
    // }

    getWeight(p,tile)
    {
        const [tx,ty] = this.worldToTile(p.x,p.y);
        return this.getWeightByTile(tx,ty,tile);
    }

    setWeight(p,weight)
    {
        let [tx,ty] = this.worldToTile(p.x,p.y);
        this.graph.grid[ty][tx].weight = weight;
        this._updateGridExt(tx,ty);
    }

    // (tx,ty)＝錨點格；tile＝體型(bb.tile)：回傳整個身體的最大 weight(有牆＝0)，身體出界＝-1
    getWeightByTile(tx,ty,tile)
    {
        const [bx,by] = this._base(tx,ty,tile);
        if(!this.isInside(bx,by)){return -1;}
        return this._graphOf(tile).grid[by][bx].weight;
    }

    processMap(map)
    {
        map.layers.forEach((layer) => {
            map.setLayer(layer.name);
            map.forEachTile((tile) => {
                let p = tile?.tileset?.tileProperties[tile.index-1];
                if(p)
                {
                    p.collides&&this.collides(tile);
                    p.interactables&&this.interactables(tile);
                }
            });
        });
            
    }   

    collides(tile)
    {
        let tD = tile?.tileset?.tileData[tile.index-1];
        if(tD)
        {
            tD.objectgroup.objects.forEach((obj) => {
                let colBoxX = tile.pixelX + obj.x;
                let colBoxY = tile.pixelY + obj.y;
                let colBoxW = obj.width;
                let colBoxH = obj.height;
                //debug(colBoxX, colBoxY, colBoxW, colBoxH);
                let zone = this.scene.add.zone(colBoxX+(colBoxW/2),colBoxY+(colBoxH/2), colBoxW,colBoxH);
                this.scene.static.add(zone);
                this.scene.mapLayer.add(zone);
            });
        }
        else
        {
            let zone = this.scene.add.zone(tile.pixelX+(tile.width/2),tile.pixelY+(tile.height/2), tile.width,tile.height);
            this.scene.static.add(zone);
            this.scene.mapLayer.add(zone);
        }
    }

    interactables(tile)
    {
        let zone = this.scene.add.zone(tile.pixelX+(tile.width/2),tile.pixelY+(tile.height/2), tile.width,tile.height);
        this.scene.interactables.add(zone);
    }

    select(p)
    {
        if(this.marker)
        {
            const tileX = this.map.worldToTileX(p.x);
            const tileY = this.map.worldToTileY(p.y);
            //debug(tileX, tileY);
            let tile = this.map.getTileAt(tileX, tileY, true, 'Tile Layer 1');

            this.marker.x = this.map.tileToWorldX(tileX);
            this.marker.y = this.map.tileToWorldY(tileY);
            //this.text.setText(`${tileX},${tileY}\n(${tile?.index})`).setPosition(this.marker.x, this.marker.y);
            this.text.setText(`${tileX},${tileY}\n(${p.x.toFixed(1)},${p.y.toFixed(1)})`).setPosition(this.marker.x, this.marker.y);

            if(this.scene.ctrl.get().pressed)
            {
                debug(tile?.tileset);
            }
        }
        
    }

    debug(p)
    {
        this.text.setText(`(${p.x.toFixed(1)},${p.y.toFixed(1)})`).setPosition(p.x, p.y);
    }

    craeteMark(map)
    {
        this.marker = this.scene.add.graphics();
        this.marker.lineStyle(2, 0x00ff00, 1);
        this.marker.strokeRect(0, 0, map.tileWidth, map.tileHeight);
        this.scene.mapLayer.add(this.marker);
        this.text = this.scene.add.text(0, 0, '0,0', {fontSize: '12px', fill: '#ffffff'});
    }

    debugDraw()
    {
        let graphics = this.scene.add.graphics();
        // this.map.renderDebug(graphics, {
        //     tileColor: null, // Non-colliding tiles
        //     collidingTileColor: new Phaser.Display.Color(243, 134, 48, 200), // Colliding tiles
        //     faceColor: new Phaser.Display.Color(40, 39, 37, 255) // Colliding face edges
        // });
    }


}



export default Map;
