import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import {FishWater, MARGIN} from '../core/fishwater.js'
const _tag = 'fish';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : fish
// 功能 : 水域(usage pond，docs/fishing.md)：水面範圍、魚影
//  水面＝prefab 的 hoverPoly(相對錨點)，沒有＝zone 方框
//  魚種表＝prefab 最上層手寫的 fish:[{id, w, time?}]（item.json 的魚、權重、time 'day'/'night' 選填）；不在 CAPS.pf(場景分頁沒有這種表單)
//  shadows＝同時幾條魚影(預設 3)；魚影怎麼游、怎麼釣在 core/fishwater.js
//--------------------------------------------------
const DAY = [6, 18];    // 白天的小時 [起, 迄)

const isDay = ()=>{const h = TimeSystem.time.h; return h >= DAY[0] && h < DAY[1];};

export class COM_Fish extends Com
{
    get tag() {return _tag;}
    get scene() {return this._root.scene;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    // 水面多邊形(相對錨點)
    _poly()
    {
        if(this._p.hoverPoly?.length >= 3) {return new Phaser.Geom.Polygon(this._p.hoverPoly.flat());}
        const z = this._p.zone;
        if(!z) {return null;}
        return new Phaser.Geom.Polygon([z.x, z.y, z.x+z.w, z.y, z.x+z.w, z.y+z.h, z.x, z.y+z.h]);
    }

    // 點(相對錨點)在水面裡，而且離每個邊至少 margin
    _inside(x, y, margin=0)
    {
        if(!this._geo || !Phaser.Geom.Polygon.Contains(this._geo, x, y)) {return false;}
        if(!margin) {return true;}
        const pts = this._geo.points;
        for(let i=0; i<pts.length; i++)
        {
            const a = pts[i], b = pts[(i+1) % pts.length];
            const line = new Phaser.Geom.Line(a.x, a.y, b.x, b.y);
            const p = Phaser.Geom.Line.GetNearestPoint(line, {x, y});
            const t = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? (p.x - a.x) / (b.x - a.x) : (p.y - a.y) / (b.y - a.y);
            const q = t < 0 ? a : t > 1 ? b : p;
            if(Math.hypot(q.x - x, q.y - y) < margin) {return false;}
        }
        return true;
    }

    // 水面裡隨便一點(相對錨點)
    _randPt()
    {
        const r = Phaser.Geom.Polygon.GetAABB(this._geo);
        for(let i=0; i<50; i++)
        {
            const x = r.x + Math.random()*r.width, y = r.y + Math.random()*r.height;
            if(this._inside(x, y, MARGIN)) {return {x, y};}
        }
        return {x:r.centerX, y:r.centerY};
    }

    // 照魚種表＋現在的時間抽一種魚
    _rollSpecies()
    {
        const now = isDay() ? 'day' : 'night';
        const pool = (this._p.fish ?? []).filter(f=>DB.item(f.id) && (!f.time || f.time===now));
        const total = pool.reduce((s, f)=>s + (f.w ?? 1), 0);
        let r = Math.random() * total;
        for(const f of pool) {if((r -= f.w ?? 1) < 0) {return f.id;}}
        return pool[0]?.id ?? null;
    }

    _spawn()
    {
        const id = this._rollSpecies();
        if(id) {this.water.spawn(id);}
    }

    _onCatch()
    {
        this._respawns.push(TimeSystem.timeAfter(this._p.respawn ?? 120));
        this.ctx.root.save?.();
    }

    // 到時間的補回來
    _checkRespawn()
    {
        const now = TimeSystem.toTotalMinutes(TimeSystem.time);
        const due = this._respawns.filter(t=>TimeSystem.toTotalMinutes(t) <= now);
        if(!due.length) {return;}
        this._respawns = this._respawns.filter(t=>TimeSystem.toTotalMinutes(t) > now);
        due.forEach(()=>this._spawn());
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root._setAct(GM.FISH, ()=>GM.EN);
        root.on(GM.FISH, (taker)=>this.water.start(taker));

        this._p = DB.prefab(this.ctx.bb.prefab) ?? {};
        this._geo = this._poly();
        this._respawns = [];
        const layer = this.scene.add.container(0, 0);
        root.putUnder?.(layer);
        this.water = new FishWater({scene:this.scene, layer, origin:()=>root, inside:this._inside.bind(this), randPt:()=>this._randPt(),
                                    send:this.ctx.send, onCatch:()=>this._onCatch(), onStep:()=>this._checkRespawn()});
        if(this._geo) {for(let i=0; i<(this._p.shadows ?? 3); i++) {this._spawn();}}

        // 每分鐘(遊戲時間)檢查魚影重生；場景關掉時 Phaser 直接 destroy、不會走 unbind，要自己取消
        const tick = ()=>this._checkRespawn();
        TimeSystem.register(tick);
        this.scene.events.once('shutdown', ()=>TimeSystem.unregister(tick));

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.inWater = (pt)=>this.water.inWater(pt);
        this.addRt('fishShadows', {get:()=>this.water.list()});
    }

    // 只在有魚被釣走(還沒補回來)時存：剩幾條＋每條補回來的時間；種類下次進地圖重抽
    load(data)
    {
        const d = data?.[_tag];
        if(!d || !this._geo) {return;}
        const w = this.water;
        while(w.fish.length > (d.n ?? w.fish.length)) {w.remove(w.fish[w.fish.length - 1]);}
        this._respawns = [...(d.respawns ?? [])];
        this._checkRespawn();
    }

    save() {return this._respawns.length ? {[_tag]:{n:this.water.fish.length, respawns:this._respawns}} : {};}
}
