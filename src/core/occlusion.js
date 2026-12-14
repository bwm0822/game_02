import {GM} from './setting.js'

// 遮擋：前景(scene.gos 裡有圖、不是角色／掉落物的物件)蓋住角色、掉落物或裝置時，在前景挖洞(docs/occlusion.md)。
// 被蓋者＝玩家＋玩家周圍 RANGE 格內、玩家看得到(los，角色不擋)的角色、掉落物(isDrop：Pickup、Remains)和有圖的裝置(isFixture)；
// 被蓋者在前景的容器裡(睡在床上＝被子正下方)不挖；
// 被蓋者的框上撒 COLS×ROWS 個點、只留剪影上的，被任一個前景 png 實心蓋住的比例(所有前景合起來)≥ ON 開洞、
// 開著的 < OFF 才關(每個被蓋者一個狀態)，開著時有蓋到點的前景都挖；
// 洞＝被蓋者剪影外擴 PAD＋柔邊 SOFT(每幀烤進 DynamicTexture)，MS 內淡入／淡出

const _alpha = new WeakMap();   // Frame → {w, h, a:Uint8ClampedArray}

function alphaOf(frame)
{
    let m = _alpha.get(frame);
    if(m) {return m;}
    const w = frame.cutWidth, h = frame.cutHeight;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data, a = new Uint8ClampedArray(w*h);
    for(let i=0; i<a.length; i++) {a[i] = d[i*4+3];}
    _alpha.set(frame, m = {w, h, a});
    return m;
}

function shown(o)
{
    for(let c=o; c; c=c.parentContainer) {if(!c.visible || c.alpha===0) {return false;}}
    return true;
}

function inside(r, o)
{
    for(let c=r.parentContainer; c; c=c.parentContainer) {if(c===o) {return true;}}
    return false;
}

// 被裝進別人容器的(睡在床上)depth 看最外層那個(pos／框本來就是世界座標)
function outer(r)
{
    let c = r;
    while(c.parentContainer) {c = c.parentContainer;}
    return c;
}

const _pt = {x:0, y:0};

// 世界座標 (wx,wy) 在 Image 上是不是實心(照位置／scale／角度／翻面／trim 換回像素)
export function opaqueAt(img, wx, wy)
{
    const fr = img.frame;
    if(!fr || !shown(img)) {return false;}
    const p = img.getWorldTransformMatrix().applyInverse(wx, wy, _pt);
    let px = p.x + img.displayOriginX, py = p.y + img.displayOriginY;
    if(img.flipX) {px = fr.realWidth - px;}
    if(img.flipY) {py = fr.realHeight - py;}
    if(fr.trimmed) {px -= fr.data.spriteSourceSize.x; py -= fr.data.spriteSourceSize.y;}
    px = Math.floor(px); py = Math.floor(py);
    const m = alphaOf(fr);
    if(px<0 || py<0 || px>=m.w || py>=m.h) {return false;}
    return m.a[py*m.w + px] >= GM.HOLE.ALPHA;
}

// 被蓋者框上 COLS×ROWS 個點，只留落在自己剪影上的；一個都沒有＝退回全部
export function samplePts(r)
{
    const {COLS, ROWS} = GM.HOLE, rect = r.getShapeRect(), all = [];
    for(let j=0; j<ROWS; j++)
    {
        const y = rect.y + (j+0.5)*rect.height/ROWS;
        for(let i=0; i<COLS; i++) {all.push({x:rect.x + (i+0.5)*rect.width/COLS, y});}
    }
    const sil = images(r.view?.shape);
    const pts = all.filter(p=>sil.some(img=>opaqueAt(img, p.x, p.y)));
    return pts.length ? pts : all;
}

// pts(挪 dx,dy)被 imgs 任一張蓋住(實心)的比例
export function coverRatio(pts, imgs, dx=0, dy=0)
{
    let n = 0;
    for(const p of pts) {if(imgs.some(img=>opaqueAt(img, p.x+dx, p.y+dy))) {n++;}}
    return pts.length ? n/pts.length : 0;
}

// 容器裡看得到的圖(粒子、光源不算)
function images(c, out=[])
{
    if(!c?.visible || c.alpha===0) {return out;}
    if(c.list) {c.list.forEach(e=>images(e, out));}
    else if(c.frame && c.type!=='ParticleEmitter') {out.push(c);}
    return out;
}

// 畫進 DynamicTexture 前：粒子藏起來、Light2D 換回預設 pipeline(Light2D 畫進去全透明)、
// postPipeline(hover 的 rexOutline)暫停(剪影會烤壞)，回傳還原的函式
function prepDraw(c)
{
    const hid = [], pipes = [], posts = [];
    const walk = e=>{
        if(e.type==='ParticleEmitter') {if(e.visible) {e.visible = false; hid.push(e);} return;}
        if(e.pipeline?.name==='Light2D') {pipes.push([e, e.pipeline]); e.resetPipeline();}
        if(e.hasPostPipeline) {posts.push(e); e.hasPostPipeline = false;}
        e.list?.forEach(walk);
    };
    walk(c);
    return ()=>{
        hid.forEach(e=>e.visible = true);
        pipes.forEach(([e, p])=>e.pipeline = p);
        posts.forEach(e=>e.hasPostPipeline = true);
    };
}

let _seq = 0;

// 一個被蓋者的洞圖：sil＝剪影、hole＝剪影外擴 PAD＋柔邊 SOFT(世界座標左上 ox,oy)
class HoleTex
{
    constructor(scene)
    {
        const n = ++_seq;
        this.scene = scene;
        this.silKey = `__occ_sil${n}`;
        this.key = `__occ_hole${n}`;
        this.w = this.h = 0;
    }

    _size(w, h)
    {
        if(w===this.w && h===this.h) {return;}
        this.destroy();
        const tm = this.scene.textures;
        this.sil = tm.addDynamicTexture(this.silKey, w, h);
        this.hole = tm.addDynamicTexture(this.key, w, h);
        this.w = w; this.h = h;
    }

    bake(r)
    {
        const s = r.view?.shape, p = s?.parentContainer;
        if(!s || !p) {return false;}
        const {PAD, SOFT} = GM.HOLE, rect = r.getShapeRect();
        const e = Math.ceil(Math.max(rect.width, rect.height)/2) + PAD + SOFT;
        this._size(Math.ceil(rect.width) + e*2, Math.ceil(rect.height) + e*2);
        this.ox = Math.floor(rect.x) - e;
        this.oy = Math.floor(rect.y) - e;

        // 照世界位置畫進 sil(遮罩先拿掉：被蓋者自己也可能是別人的前景)
        const at = p.getWorldTransformMatrix().transformPoint(s.x, s.y);
        const mask = s.mask, restore = prepDraw(s);
        s.mask = null;
        const sx = s.x, sy = s.y;
        this.sil.clear().draw(s, at.x - this.ox, at.y - this.oy);
        s.setPosition(sx, sy);
        s.mask = mask;
        restore();

        // 外擴：圓周上蓋印；柔邊：再往外幾圈、每圈淡一點
        const hole = this.hole.clear();
        hole.beginDraw();
        hole.batchDrawFrame(this.silKey, undefined, 0, 0, 1);
        for(const [d, n, a] of rings(PAD, SOFT))
        {
            for(let i=0; i<n; i++)
            {
                const t = i/n*Math.PI*2;
                hole.batchDrawFrame(this.silKey, undefined, Math.cos(t)*d, Math.sin(t)*d, a);
            }
        }
        hole.endDraw();
        return true;
    }

    // 世界座標 (x,y) 在剪影本身上
    hit(r, x, y) {return images(r.view?.shape).some(img=>opaqueAt(img, x, y));}

    destroy()
    {
        this.sil?.destroy();
        this.hole?.destroy();
        this.sil = this.hole = null;
        this.w = this.h = 0;
    }
}

// [半徑, 方向數, alpha]：PAD 內實心、往外 SOFT 每 1.5px 一圈淡出
function rings(PAD, SOFT)
{
    const out = [];
    for(let d=2; d<PAD; d+=2) {out.push([d, 8, 1]);}
    if(PAD>0) {out.push([PAD, 16, 1]);}
    const n = Math.max(1, Math.round(SOFT/1.5));
    for(let i=1; i<=n; i++) {out.push([PAD + SOFT*i/n, 16, 0.35*(1 - (i-1)/n)]);}
    return out;
}

export class Occlusion
{
    constructor(scene)
    {
        this.scene = scene;
        this._occ = new Map();  // 前景 → Map(被蓋者 → {k:0～1 洞的濃度, on})
        this._tex = new Map();  // 被蓋者 → HoleTex
        this._on = new Set();   // 上一幀判到被擋的被蓋者(遲滯)
        scene.events.once('shutdown', ()=>this.clear());   // 洞圖在全域 TextureManager，換地圖要清
    }

    // 這幀要檢查的被蓋者(角色＋掉落物＋有圖的裝置)：玩家永遠算，其他要在 RANGE 格內、看得到
    _targets(player, others)
    {
        const {scene} = this, R = GM.HOLE.RANGE, hw = GM.TILE_W*R, hh = GM.TILE_H*R;
        const pp = player.pos;
        return [...scene.roles, ...others].filter(r=>{
            if(!r.visible || !r.getShapeRect) {return false;}
            if(r===player) {return true;}
            const rp = r.pos;
            return Math.abs(rp.x-pp.x)<=hw && Math.abs(rp.y-pp.y)<=hh && scene.map.los(pp, rp, {roles:false});
        });
    }

    update(delta)
    {
        const player = GM.player;
        if(player?.scene===this.scene)
        {
            const rset = new Set(this.scene.roles), gos = Object.values(this.scene.gos);
            const others = gos.filter(g=>g.isDrop || g.isFixture && g.occSprites?.().some(img=>img.visible));
            const occs = gos.filter(g=>g.occSprites && g.visible && !rset.has(g) && !g.isDrop);
            const was = this._on;
            this._on = new Set();
            for(const r of this._targets(player, others))
            {
                const rect = r.getShapeRect(), depth = outer(r).depth;
                const fronts = [];
                for(const o of occs)
                {
                    if(o===r || o.depth <= depth || inside(r, o) || !Phaser.Geom.Rectangle.Overlaps(rect, o.getShapeRect())) {continue;}
                    const imgs = o.occSprites();
                    if(imgs.length) {fronts.push({o, imgs, n:0});}
                }
                if(!fronts.length) {continue;}
                const pts = samplePts(r);
                let n = 0;
                for(const p of pts)
                {
                    let hit = false;
                    for(const f of fronts) {if(f.imgs.some(img=>opaqueAt(img, p.x, p.y))) {f.n++; hit = true;}}
                    if(hit) {n++;}
                }
                const ratio = n/pts.length;
                if(!(was.has(r) ? ratio >= GM.HOLE.OFF : ratio >= GM.HOLE.ON)) {continue;}
                this._on.add(r);
                for(const f of fronts)
                {
                    if(!f.n) {continue;}
                    let holes = this._occ.get(f.o);
                    if(!holes) {this._occ.set(f.o, holes = new Map());}
                    const h = holes.get(r);
                    if(h) {h.hit = true;}
                    else {holes.set(r, {k:0, on:false, hit:true});}
                }
            }
        }
        else {this._on.clear();}
        this._animate(delta);
    }

    // 這幀有判到(hit)＝淡入，沒有＝淡出，淡到 0 拿掉；每個被蓋者的洞圖一幀烤一次、前景共用
    _animate(delta)
    {
        const step = delta / GM.HOLE.MS, baked = new Map();
        const texOf = r=>{
            if(baked.has(r)) {return baked.get(r);}
            let t = this._tex.get(r);
            if(!t) {this._tex.set(r, t = new HoleTex(this.scene));}
            const ok = t.bake(r) ? t : null;
            baked.set(r, ok);
            return ok;
        };
        for(const [o, holes] of this._occ)
        {
            if(!o.scene) {this._occ.delete(o); continue;}
            const list = [];
            for(const [r, h] of holes)
            {
                if(!r.scene) {holes.delete(r); continue;}
                h.on = h.hit;
                h.hit = false;
                h.k = Math.min(1, Math.max(0, h.k + (h.on ? step : -step)));
                if(!h.on && h.k<=0) {holes.delete(r); continue;}
                const t = texOf(r);
                if(t) {list.push({key:t.key, x:t.ox, y:t.oy, k:h.k, hit:(x, y)=>t.hit(r, x, y)});}
            }
            o.setHoles(list);
            if(!holes.size) {this._occ.delete(o);}
        }
        for(const [r, t] of this._tex) {if(!baked.has(r)) {t.destroy(); this._tex.delete(r);}}
    }

    clear()
    {
        for(const o of this._occ.keys()) {o.scene && o.setHoles([]);}
        this._occ.clear();
        this._on.clear();
        for(const t of this._tex.values()) {t.destroy();}
        this._tex.clear();
    }
}
