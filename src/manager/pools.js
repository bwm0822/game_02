import DB from '../data/db.js'
import TimeSystem from '../systems/time.js'
import {FishWater, MARGIN} from '../core/fishwater.js'
import {playParticle} from '../core/particle.js'
import {keyOf, components, maskOf, shoreAt, breed, bridgeOf, LAND} from '../data/pooldata.js'

//--------------------------------------------------
// 挖的水池(docs/fishing.md「挖水池」)：地圖上每一格水＝一個物件(usage pool，com_pool.js)，相鄰的水格合成一個 Pool
//  Pool 管魚(1 格 1 條)、繁殖、岸邊的圖；水格增減之後延後一次重新分組(讀檔時所有水格都建好才算容量)：
//   接起來＝魚合在一起、倒數取比較快的；斷開＝魚照位置分、擠不下的移到另一邊、兩邊都滿了才消失，倒數兩邊都沿用
//--------------------------------------------------
const WATER = ['terrain_tiles_v2', 153];
const CELL = 'cell';     // texOf() 的 frame
const DEPTH = 0.5;      // 魚影、釣線：在水面(depth 0)上面、所有角色下面
const TOP = 0.7;        // 橋面(com_pool 的 0.6)上面：浮標、釣線
const DECK = [0xa87848, 0x94683c, 0x9f7042], BEAM = 0x6b4726, INSET = 4;    // 橋：木板(輪流)、兩側的邊條、靠水那邊往內縮幾 px
const WALL = [0x5f4129, 0x7a5636], LINE = 0x3a2616, SHADE = 0.72;    // 坑壁(暗、亮)、外框線、坑壁在水面上的影子

const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);
const _days = (id)=>DB.item(id)?.fish?.breed ?? 0;

// 一格水的圖：水的圖塊照岸邊形狀切圓角、畫坑壁；同一種形狀共用一張
function texOf(scene, mask, size)
{
    const key = `_pool_${mask}`;
    if(scene.textures.exists(key)) {return key;}
    // 多一欄：邊長 2 的次方的貼圖 WebGL 會循環取樣，格子邊緣會滲到對面的顏色
    const tex = scene.textures.createCanvas(key, size+1, size), ctx = tex.getContext();
    const f = scene.textures.getFrame(...WATER);
    ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size), px = img.data;
    const rgb = (i, c)=>{px[i] = c >> 16; px[i+1] = c >> 8 & 255; px[i+2] = c & 255; px[i+3] = 255;};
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
            else if(d < wall + 1 + 3*n) {px[i] *= SHADE; px[i+1] *= SHADE; px[i+2] *= SHADE;}
        }
    }
    ctx.putImageData(img, 1, 0);
    ctx.putImageData(img, 0, 0);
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
        this.at = {};       // 繁殖倒數的起點 {魚 id: 總分鐘}
        this.size = mgr.map.map.tileWidth;
        this.layer = mgr.scene.add.container(0, 0).setDepth(DEPTH);
        this.top = mgr.scene.add.container(0, 0).setDepth(TOP);
        this.water = new FishWater({scene:mgr.scene, layer:this.layer, top:this.top, covered:(pt)=>!!mgr.cells.get(this._key(pt.x, pt.y))?.bridged, origin:()=>({x:0, y:0}),
                                    inside:(x, y, m)=>this._inside(x, y, m), randPt:(from)=>this._randPt(from),
                                    send:(...a)=>mgr.scene.events.emit(...a), onCatch:()=>this.update()});
        this._masks = Object.fromEntries(keys.map(k=>[k, maskOf(n=>this._has.has(n), ...k.split(',').map(Number))]));
        keys.forEach(k=>mgr.cells.get(k).setImg(texOf(mgr.scene, this._masks[k], this.size), CELL));
    }

    get cap() {return this.keys.length;}
    get count() {return this.water.fish.length;}
    get room() {return this.cap - this.count;}
    get cells() {return this.keys.map(k=>this._mgr.cells.get(k).root);}

    has(key) {return this._has.has(key);}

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

    // at＝從哪裡冒出來(不在水裡＝隨便一點)
    add(id, at=null) {return this.water.spawn(id, at && this._inside(at.x, at.y) ? at : null);}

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

    // 補算繁殖到現在(魚或格子變了、時間前進時叫)
    update()
    {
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

    fishIn(key) {return this.water.fish.filter(f=>this._key(f.g.x, f.g.y)===key).map(f=>f.id);}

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
        const tick = ()=>this.list.forEach(p=>p.update());
        TimeSystem.register(tick);
        scene.events.once('shutdown', ()=>{
            TimeSystem.unregister(tick);
            scene.events.off('update', this._rebuild, this);
            scene._pools = null;
        });
    }

    get list() {this._rebuild(); return this._list;}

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

        for(const p of old.values())
        {
            const to = fresh.filter(n=>n.keys.some(k=>p.has(k)));
            this._move(p.water.fish.map(({id, g})=>({id, x:g.x, y:g.y, angle:g.angle})), to);
            to.forEach(n=>this._joinAt(n, p.at));
            p.destroy();
        }
        for(const {key, fish, at} of this._loads)
        {
            const p = this._list.find(n=>n.has(key));
            if(!p) {continue;}
            fish.filter(id=>DB.item(id)?.fish && p.room > 0).forEach(id=>p.add(id));     // 魚的 id 不見了(mod 拿掉)＝沒有這條
            this._joinAt(p, at);
        }
        this._loads = [];
        this._list.forEach(p=>p.update());
        this.drawBridges();
    }

    // 水格或橋變了：每格橋重挑圖(接法看四周)
    drawBridges()
    {
        const has = (k)=>this.cells.has(k), bridged = (k)=>!!this.cells.get(k)?.bridged;
        for(const [k, com] of this.cells)
        {
            if(com.bridged) {com.setDeck(deckOf(this.scene, bridgeOf(has, bridged, ...k.split(',').map(Number)), this.map.map.tileWidth), CELL);}
        }
    }

    _joinAt(p, at) {for(const [id, t] of Object.entries(at)) {p.at[id] = Math.min(p.at[id] ?? Infinity, t);}}

    _move(fish, to)
    {
        const rest = fish.filter(f=>{
            const p = to.find(n=>n.has(n._key(f.x, f.y)));
            if(!p || p.room <= 0) {return true;}
            p.add(f.id, f);
            return false;
        });
        for(const f of rest) {to.find(n=>n.room > 0)?.add(f.id);}
    }
}
