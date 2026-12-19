import DB from '../data/db.js'
import TimeSystem from '../systems/time.js'
import {FishWater, MARGIN} from '../core/fishwater.js'
import {playParticle} from '../core/particle.js'
import {keyOf, components, maskOf, shoreAt, breed, bridgeOf, LAND} from '../data/pooldata.js'
import {shareCount, rollFish, restock, LOOKS} from '../data/waterdata.js'
import {flowExits, flowField} from '../data/flowdata.js'
import {WaterSurf, WATER_PIPE} from '../core/watersurf.js'
import Record from '../infra/record.js'

//--------------------------------------------------
// 水(docs/fishing.md「挖水池」「湖泊／河流」)：地圖上每一格水＝一個物件(usage pool，com_pool.js)，相鄰的水格合成一個 Pool
//  Pool 管魚(最多 1 格 1 條)、岸邊的圖；全是挖的＝同種會繁殖，含 Tiled 畫的水(wild)＝不繁殖、照湖的設定整片一個倒數補魚
//  水格增減之後延後一次重新分組(讀檔時所有水格都建好才算容量)：
//   接起來＝魚合在一起、倒數取比較快的；斷開＝魚照位置分、擠不下的移到另一邊、兩邊都滿了才消失，倒數兩邊都沿用
//  湖(lake＝Tiled 設定物件的 id)：水格記得自己是哪個湖、補進來的魚記得是哪個湖的；兩個湖挖通＝各補各的，一個湖斷開＝總條數照格數分
//--------------------------------------------------
const WATER = ['terrain_tiles_v2', 153];
const CELL = 'cell';     // texOf() 的 frame
const OVER = 8;          // 一格的圖右半邊(岸邊的疊層)跟左半邊隔幾 px
const DEPTH = 0.5;      // 魚影、釣線：在水面(depth 0)上面、所有角色下面
const TOP = 0.7;        // 橋面(com_pool 的 0.6)上面：浮標、釣線
const DECK = [0xa87848, 0x94683c, 0x9f7042], BEAM = 0x6b4726, INSET = 4;    // 橋：木板(輪流)、兩側的邊條、靠水那邊往內縮幾 px
const WALL = [0x5f4129, 0x7a5636], LINE = 0x3a2616, SHADE = 0.72;    // 坑壁(暗、亮)、外框線、坑壁在水面上的影子

const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);
const _days = (id)=>DB.item(id)?.fish?.breed ?? 0;
const _lakeKey = (id)=>`@${id}`;      // Pool.at 裡湖的倒數(魚的繁殖倒數＝魚 id)

// 一格水的圖：水的圖塊照岸邊形狀切圓角、畫坑壁；同一種形狀共用一張
//  左半邊(frame CELL)＝水＋岸；右半邊＝只有岸(水的地方透明)，水面 shader(watersurf.js)拿它蓋在會動的水上
function texOf(scene, mask, size)
{
    const key = `_pool_${mask}`;
    if(scene.textures.exists(key)) {return key;}
    // 多一欄：邊長 2 的次方的貼圖 WebGL 會循環取樣，格子邊緣會滲到對面的顏色
    const half = size + OVER;
    const tex = scene.textures.createCanvas(key, half*2, size), ctx = tex.getContext();
    const f = scene.textures.getFrame(...WATER);
    ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size), px = img.data;
    const shore = ctx.createImageData(size, size), sx = shore.data;
    const rgb = (i, c)=>{for(const a of [px, sx]) {a[i] = c >> 16; a[i+1] = c >> 8 & 255; a[i+2] = c & 255; a[i+3] = 255;}};
    for(let y=0; y<size; y++)
    {
        for(let x=0; x<size; x++)
        {
            const i = (y*size + x)*4, {d, n} = shoreAt(mask, x+0.5, y+0.5, size);
            const wall = 2.5 + 5*n;      // 北岸看得到坑壁，其他邊只有一條
            if(d < 0) {px[i+3] = 0;}
            else if(d < 1) {rgb(i, LINE);}
            else if(d < wall) {rgb(i, WALL[d < 1 + (wall-1)/2 ? 1 : 0]);}
            else if(d < wall + 1) {rgb(i, LINE);}
            else if(d < wall + 1 + 3*n) {px[i] *= SHADE; px[i+1] *= SHADE; px[i+2] *= SHADE; sx[i+3] = 255*(1-SHADE);}
        }
    }
    ctx.putImageData(img, 1, 0);
    ctx.putImageData(img, 0, 0);
    for(const dx of [1, -1, 0]) {ctx.putImageData(shore, half + dx, 0);}     // 左右各多一欄，理由同上
    tex.add(CELL, 0, 0, 0, size, size);
    tex.refresh();
    return key;
}

// 一格橋面的圖：木板跟走的方向垂直，靠水的邊往內縮、有邊條，南邊在水面上留一條影子
function deckOf(scene, {open, cut, dir}, size)
{
    const key = `_bridge_${open}_${cut}${dir}`;
    if(scene.textures.exists(key)) {return key;}
    const tex = scene.textures.createCanvas(key, size+1, size), ctx = tex.getContext();     // 多一欄：同 texOf()
    const hex = (c)=>`#${c.toString(16).padStart(6, '0')}`;
    const inset = (b)=>open & b ? 0 : INSET;
    const x0 = inset(LAND.W), y0 = inset(LAND.N), x1 = size - inset(LAND.E), y1 = size - inset(LAND.S);
    const w = x1 - x0, h = y1 - y0;
    const rect = (c, ...r)=>{ctx.fillStyle = c; ctx.fillRect(...r);};
    if(y1 < size) {rect('rgba(10,26,40,0.35)', x0, y1, w, 3);}
    const P = 8;        // 一片木板多寬(含 1px 縫)
    for(let i=0; i*P<size; i++)
    {
        const c = hex(DECK[i % DECK.length]);
        if(dir==='h')
        {
            const a = Math.max(i*P, x0), b = Math.min((i+1)*P, x1);
            if(b > a) {rect(c, a, y0, b-a, h); rect(hex(LINE), b-1, y0, 1, h);}
        }
        else
        {
            const a = Math.max(i*P, y0), b = Math.min((i+1)*P, y1);
            if(b > a) {rect(c, x0, a, w, b-a); rect(hex(LINE), x0, b-1, w, 1);}
        }
    }
    const edge = (b, beam, line)=>{if(!(open & b)) {rect(hex(BEAM), ...beam); rect(hex(LINE), ...line);}};
    edge(LAND.N, [x0, y0, w, 3], [x0, y0, w, 1]);
    edge(LAND.S, [x0, y1-3, w, 3], [x0, y1-1, w, 1]);
    edge(LAND.W, [x0, y0, 3, h], [x0, y0, 1, h]);
    edge(LAND.E, [x1-3, y0, 3, h], [x1-1, y0, 1, h]);
    for(const [b, cx, cy] of [[LAND.NW, 0, 0], [LAND.NE, 1, 0], [LAND.SW, 0, 1], [LAND.SE, 1, 1]])
    {
        if(!(cut & b)) {continue;}
        const at = (n)=>[cx*(size-n), cy*(size-n), n, n];
        rect(hex(BEAM), ...at(INSET+3));
        rect(hex(LINE), ...at(INSET+1));
        ctx.clearRect(...at(INSET));
    }
    ctx.drawImage(tex.canvas, size-1, 0, 1, size, size, 0, 1, size);
    tex.add(CELL, 0, 0, 0, size, size);
    tex.refresh();
    return key;
}

class Pool
{
    constructor(mgr, keys, sig)
    {
        this._mgr = mgr;
        this.keys = keys;
        this.sig = sig;
        this._has = new Set(keys);
        this.at = {};       // 倒數的起點 {魚 id 或 '@湖': 總分鐘}
        this.lakes = {};    // 這池裡的湖 {id: 分到幾條}(Pools._quota)
        this.size = mgr.map.map.tileWidth;
        this.layer = mgr.scene.add.container(0, 0).setDepth(DEPTH);
        this.top = mgr.scene.add.container(0, 0).setDepth(TOP);
        this.water = new FishWater({scene:mgr.scene, layer:this.layer, top:this.top, covered:(pt)=>!!mgr.cells.get(this._key(pt.x, pt.y))?.bridged, origin:()=>({x:0, y:0}),
                                    inside:(x, y, m)=>this._inside(x, y, m), randPt:(from)=>this._randPt(from),
                                    ripple:(x, y, size)=>mgr.surf.ripple(x, y, size), send:(...a)=>mgr.scene.events.emit(...a), onCatch:()=>this.update()});
        this._masks = Object.fromEntries(keys.map(k=>[k, maskOf(n=>this._has.has(n) || mgr.outside(n), ...k.split(',').map(Number))]));
        keys.forEach(k=>mgr.cells.get(k).setImg(texOf(mgr.scene, this._masks[k], this.size), CELL, WATER_PIPE));
    }

    get cap() {return this.keys.length;}
    get wild() {return this.keys.some(k=>this._mgr.cells.get(k).wild);}
    get count() {return this.water.fish.length;}
    get room() {return this.cap - this.count;}
    get cells() {return this.keys.map(k=>this._mgr.cells.get(k).root);}

    has(key) {return this._has.has(key);}

    // 這格在這池上面(船、甲板、橋)或貼著它(含斜角)
    near(tx, ty) {return [-1, 0, 1].some(i=>[-1, 0, 1].some(j=>this.has(keyOf(tx+i, ty+j))));}

    counts()
    {
        const n = {};
        this.water.fish.forEach(f=>{n[f.id] = (n[f.id] ?? 0) + 1;});
        return n;
    }

    _key(x, y) {return keyOf(...this._mgr.map.worldToTile(x, y));}

    _inside(x, y, m=0)
    {
        const k = this._key(x, y);
        if(!this.has(k)) {return false;}
        const s = this.size, {d, n} = shoreAt(this._masks[k], x - Math.floor(x/s)*s, y - Math.floor(y/s)*s, s);
        return m ? d >= m + 3*n : d > 0;
    }

    // 兩點之間直直游，路上都在水裡
    _clear(a, b)
    {
        const n = Math.ceil(Math.hypot(b.x-a.x, b.y-a.y) / 6);
        for(let i=1; i<n; i++) {if(!this._inside(a.x + (b.x-a.x)*i/n, a.y + (b.y-a.y)*i/n, 4)) {return false;}}
        return true;
    }

    _randPt(from)
    {
        const s = this.size;
        for(let i=0; i<40; i++)
        {
            const [tx, ty] = this.keys[Math.floor(Math.random()*this.keys.length)].split(',').map(Number);
            const p = {x:(tx + Math.random())*s, y:(ty + Math.random())*s};
            if(this._inside(p.x, p.y, MARGIN) && (!from || this._clear(from, p))) {return p;}
        }
        if(from) {return {x:from.x, y:from.y};}
        const [tx, ty] = this.keys[0].split(',').map(Number);
        return {x:(tx + 0.5)*s, y:(ty + 0.5)*s};
    }

    // at＝從哪裡冒出來(不在水裡＝隨便一點)；lake＝哪個湖補的(玩家放的沒有)
    add(id, at=null, lake=undefined)
    {
        const f = this.water.spawn(id, at && this._inside(at.x, at.y) ? at : null);
        f.lake = lake;
        return f;
    }

    _lakeCount(id) {return this.water.fish.filter(f=>f.lake==id).length;}

    // 湖第一次出現：直接放滿
    seed(lake)
    {
        for(let n=this.lakes[lake] ?? 0; n>0 && this.room>0; n--)
        {
            const id = rollFish(this._mgr.lakes[lake].fish, _now());
            if(id) {this.add(id, null, lake);}
        }
    }

    // 湖補魚(整片一個倒數)
    _restock()
    {
        const now = _now(), at = {};
        for(const [lake, cap] of Object.entries(this.lakes))
        {
            const def = this._mgr.lakes[lake], n = this._lakeCount(lake), key = _lakeKey(lake);
            const r = restock(n, Math.min(cap, n + Math.max(0, this.room)), this.at[key], now, def.respawn, t=>rollFish(def.fish, t));
            r.born.forEach(id=>this.add(id, null, lake));
            if(r.at!==undefined) {at[key] = r.at;}
        }
        this.at = at;
    }

    // 放一條魚：滿了回傳 false
    stock(id, at)
    {
        if(this.room <= 0) {return false;}
        this.add(id, at);
        const scene = this._mgr.scene;
        playParticle(scene, DB.particle('splash'), {x:at.x, y:at.y});
        this.update();
        return true;
    }

    // 補算繁殖／補魚到現在(魚或格子變了、時間前進時叫)
    update()
    {
        if(this.wild) {this._restock(); return;}
        const now = _now();
        for(const id of breed(this.counts(), this.cap, this.at, now, _days))
        {
            const g = this.water.fish.find(f=>f.id===id)?.g;
            this.add(id, g && {x:g.x, y:g.y});
        }
    }

    // 各種魚再幾分鐘多一條 {id: 分鐘}(沒在倒數的不列)
    due()
    {
        this.update();
        return Object.fromEntries(Object.entries(this.at).map(([id, at])=>[id, at + _days(id)*1440 - _now()]));
    }

    // 存檔用：游在這格裡的魚 [id 或 [id, 湖]]
    fishIn(key) {return this.water.fish.filter(f=>this._key(f.g.x, f.g.y)===key).map(f=>f.lake!==undefined && this.wild ? [f.id, f.lake] : f.id);}

    destroy()
    {
        this.water.destroy();
        this.layer.destroy();
        this.top.destroy();
    }
}

export default class Pools
{
    // 每個場景一份(第一格水建立時才有)，關場景時丟掉
    static of(scene) {return scene._pools ??= new Pools(scene);}

    constructor(scene)
    {
        this.scene = scene;
        this.map = scene.map;
        this.cells = new Map();     // key → com_pool
        this._list = [];
        this._loads = [];           // 讀檔帶來、還沒放進池子的 {key, fish, at}
        this.lakes = {};            // Tiled 設定物件 id → waterdata.js 的 waterDef()
        this._exits = {};           // 河的出口 {湖: [格]}
        this.surf = new WaterSurf(scene, this.map.map, scene.textures.getFrame(...WATER));
        this.gone = new Set();      // Tiled 畫的水被填掉的格子
        this._seen = new Set();     // 放過魚的湖(存檔記著，沒記的第一次進來放滿)
        this._hold = false;
        const tick = ()=>this.list.forEach(p=>p.update());
        TimeSystem.register(tick);
        scene.events.once('shutdown', ()=>{
            TimeSystem.unregister(tick);
            scene.events.off('update', this._rebuild, this);
            this.surf.destroy();
            scene._pools = null;
        });
    }

    get list() {this._rebuild(); return this._list;}

    // 地圖的水建好、挖的水(runtime 存檔)還沒建之前先不分池，不然魚會少算、提早補
    set hold(on) {this._hold = on;}

    // 地圖外面那一圈當成水：河流到地圖邊不畫岸
    outside(key) {return !this.map.isInside(...key.split(',').map(Number));}

    // Tiled 畫的水：設湖的設定、讀存檔的填掉的格子；lakeOf＝{格: 湖}；回傳每格的 {fish, at, bridge}
    initWater(lakes, lakeOf)
    {
        const {width, height} = this.map.map;
        for(const [id, {flow}] of Object.entries(lakes))
        {
            if(flow) {this._exits[id] = flowExits(Object.keys(lakeOf).filter(k=>lakeOf[k]==id), flow, width, height);}
        }
        const d = Record.game.scenes?.[this.scene._data.map]?._water;
        this.lakes = lakes;
        this.hold = true;
        d?.gone?.forEach(k=>this.gone.add(k));
        d?.seen?.forEach(id=>this._seen.add(String(id)));
        return d?.cells ?? {};
    }

    // 存 Tiled 畫的水 scenes[地圖]._water＝{seen:[湖], gone:[格], cells:{格:{fish, at, bridge}}}；挖的水格自己存在 runtime
    save()
    {
        if(this._hold) {return;}     // 還沒分池，別用空的蓋掉存檔
        const cells = {};
        for(const p of this.list)
        {
            const keys = p.keys.filter(k=>this.cells.get(k).wild);
            keys.forEach((k, i)=>{
                const fish = p.fishIn(k), d = {};
                if(fish.length) {d.fish = fish;}
                if(i===0 && Object.keys(p.at).length) {d.at = {...p.at};}
                const c = this.cells.get(k);
                if(c.bridged && !c.fixed) {d.bridge = true;}
                if(Object.keys(d).length) {cells[k] = d;}
            });
        }
        if(!this._seen.size && !this.gone.size && !Object.keys(cells).length) {return;}
        const s = (Record.game.scenes ??= {})[this.scene._data.map] ??= {};
        s._water = {seen:[...this._seen], gone:[...this.gone], cells};
    }

    at(key) {return this.list.find(p=>p.has(key)) ?? null;}

    add(key, com) {this.cells.set(key, com); this._mark();}
    remove(key) {this.cells.delete(key); this._mark();}
    load(key, {fish=[], at={}}) {this._loads.push({key, fish, at}); this._mark();}

    _mark()
    {
        if(this._dirty) {return;}
        this._dirty = true;
        this.scene.events.once('update', this._rebuild, this);
    }

    _rebuild()
    {
        if(!this._dirty) {return;}
        if(this._hold) {this.scene.events.once('update', this._rebuild, this); return;}
        this._dirty = false;
        const old = new Map(this._list.map(p=>[p.sig, p]));
        const fresh = [];
        this._list = components([...this.cells.keys()]).map(keys=>{
            const sig = [...keys].sort().join(' ');
            const same = old.get(sig);
            if(same) {old.delete(sig); return same;}
            const p = new Pool(this, keys, sig);
            fresh.push(p);
            return p;
        });

        this._quota();
        for(const p of old.values())
        {
            const to = fresh.filter(n=>n.keys.some(k=>p.has(k)));
            this._move(p.water.fish.map(({id, lake, g})=>({id, lake, x:g.x, y:g.y, angle:g.angle})), to);
            to.forEach(n=>this._joinAt(n, p.at));
            p.destroy();
        }
        for(const {key, fish, at} of this._loads)
        {
            const p = this._list.find(n=>n.has(key));
            if(!p) {continue;}
            for(const f of fish)
            {
                const [id, lake] = Array.isArray(f) ? f : [f];
                if(!DB.item(id)?.fish || p.room <= 0 || (lake!==undefined && !this.lakes[lake])) {continue;}     // 魚或湖的 id 不見了(mod、地圖改過)＝沒有這條
                p.add(id, null, lake);
            }
            this._joinAt(p, at);
        }
        this._loads = [];
        for(const id of Object.keys(this.lakes))
        {
            if(this._seen.has(id)) {continue;}
            this._seen.add(id);
            this._list.forEach(p=>p.seed(id));
        }
        this._list.forEach(p=>p.update());
        this.drawBridges();
        this.drawSurf();
    }

    // 水格變了：重算每格的流向、水面的數字；挖的、沒設定的水＝照範本 lake、不流
    drawSurf()
    {
        const keys = [...this.cells.keys()], calm = DB.waters().lake ?? {};
        const fields = Object.fromEntries(Object.entries(this._exits).map(([id, exits])=>[id, flowField(keys, exits, this.lakes[id].flow)]));
        this.surf.setCells(keys.map(key=>{
            const {lake:id, wild} = this.cells.get(key), def = this.lakes[id] ?? calm;
            return {key, id:def===calm ? (wild ? 'none' : 'pool') : id, name:def.name ?? (wild ? '沒設定的水' : '水池'), dir:fields[id]?.[key] ?? null, ...Object.fromEntries(LOOKS.map(k=>[k, def[k]]))};
        }));
    }

    // 每個湖的總條數照剩下的格數分給各池
    _quota()
    {
        this._list.forEach(p=>{p.lakes = {};});
        for(const [id, def] of Object.entries(this.lakes))
        {
            const ps = this._list.map(p=>({p, n:p.keys.filter(k=>this.cells.get(k).lake==id).length})).filter(e=>e.n);
            shareCount(def.count, ps.map(e=>e.n)).forEach((c, i)=>{ps[i].p.lakes[id] = c;});
        }
    }

    // 水格或橋變了：每格橋重挑圖(接法看四周)
    drawBridges()
    {
        const has = (k)=>this.cells.has(k), bridged = (k)=>!!this.cells.get(k)?.bridged;
        for(const [k, com] of this.cells)
        {
            if(com.bridged && !com.fixed) {com.setDeck(deckOf(this.scene, bridgeOf(has, bridged, ...k.split(',').map(Number)), this.map.map.tileWidth), CELL);}
        }
    }

    _joinAt(p, at) {for(const [id, t] of Object.entries(at)) {p.at[id] = Math.min(p.at[id] ?? Infinity, t);}}

    _move(fish, to)
    {
        const rest = fish.filter(f=>{
            const p = to.find(n=>n.has(n._key(f.x, f.y)));
            if(!p || p.room <= 0) {return true;}
            p.add(f.id, f, f.lake);
            return false;
        });
        for(const f of rest) {to.find(n=>n.room > 0)?.add(f.id, null, f.lake);}
    }
}
