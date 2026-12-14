import {GM} from './setting.js'

// 遮擋：前景(scene.gos 裡有圖、不是角色／掉落物的物件)蓋住角色、掉落物或裝置時，在前景挖橢圓洞(docs/occlusion.md)。
// 被蓋者＝玩家＋玩家周圍 RANGE 格內、玩家看得到(los，角色不擋)的角色、掉落物(isDrop：Pickup、Remains)和有圖的裝置(isFixture)；
// 被蓋者在前景的容器裡(睡在床上＝被子正下方)不挖；
// 被蓋者的框上撒 COLS×ROWS 個點，前景 png 在那點實心的比例 ≥ ON 開洞、開著的 < OFF 才關，洞半徑 MS 內長大／縮回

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

// rect 上 COLS×ROWS 個取樣點，被 imgs 任一張蓋住(實心)的比例
export function coverRatio(rect, imgs)
{
    const {COLS, ROWS} = GM.HOLE;
    let n = 0;
    for(let j=0; j<ROWS; j++)
    {
        const y = rect.y + (j+0.5)*rect.height/ROWS;
        for(let i=0; i<COLS; i++)
        {
            const x = rect.x + (i+0.5)*rect.width/COLS;
            if(imgs.some(img=>opaqueAt(img, x, y))) {n++;}
        }
    }
    return n/(COLS*ROWS);
}

export class Occlusion
{
    constructor(scene)
    {
        this.scene = scene;
        this._occ = new Map();  // 前景 → Map(被蓋者 → {k:0～1 洞的大小, on})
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
            for(const r of this._targets(player, others))
            {
                const rect = r.getShapeRect(), depth = outer(r).depth;
                for(const o of occs)
                {
                    if(o===r || o.depth <= depth || inside(r, o) || !Phaser.Geom.Rectangle.Overlaps(rect, o.getShapeRect())) {continue;}
                    const imgs = o.occSprites();
                    if(!imgs.length) {continue;}
                    const holes = this._occ.get(o);
                    const h = holes?.get(r);
                    const ratio = coverRatio(rect, imgs);
                    const on = h?.on ? ratio >= GM.HOLE.OFF : ratio >= GM.HOLE.ON;
                    if(!on) {continue;}
                    if(h) {h.hit = true;}
                    else
                    {
                        if(!holes) {this._occ.set(o, new Map());}
                        this._occ.get(o).set(r, {k:0, on:false, hit:true});
                    }
                }
            }
        }
        this._animate(delta);
    }

    // 這幀有判到(hit)＝長大，沒有＝縮回，縮到 0 拿掉
    _animate(delta)
    {
        const step = delta / GM.HOLE.MS, {SCALE} = GM.HOLE;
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
                const rect = r.getShapeRect();
                list.push({x:rect.centerX, y:rect.centerY, rx:rect.width/2*SCALE*h.k, ry:rect.height/2*SCALE*h.k});
            }
            o.setHoles(list);
            if(!holes.size) {this._occ.delete(o);}
        }
    }

    clear()
    {
        for(const o of this._occ.keys()) {o.scene && o.setHoles([]);}
        this._occ.clear();
    }
}
