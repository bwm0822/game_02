import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
const _tag = 'fish';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : fish
// 功能 : 水域(usage pond，docs/fishing-plan.md)：水面範圍、魚影
//  水面＝prefab 的 hoverPoly(相對錨點)，沒有＝zone 方框
//  魚種表＝prefab 最上層手寫的 fish:[{id, w, time?}]（item.json 的魚、權重、time 'day'/'night' 選填）；不在 CAPS.pf(場景分頁沒有這種表單)
//  shadows＝同時幾條魚影(預設 3)；魚影大小看魚的 item.json fish.size(1～3)
//  魚影照真實時間在水面裡慢慢游(純外觀，不跟回合)
//  釣魚：包包或手上有魚竿(cat_sub rod，item.json rod:{range 格, speed ms/回合}) → 拿出來 → taker.aim() 點水面 → 揮竿、浮標 → taker.busy()
//--------------------------------------------------
const DAY = [6, 18];    // 白天的小時 [起, 迄)
const SPEED = 18;       // 魚影游的速度 px/s
const MARGIN = 10;      // 魚影離水邊至少幾 px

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

    _inWater(pt)
    {
        const {root} = this.ctx;
        return this._inside(pt.x - root.x, pt.y - root.y);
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
        if(!id) {return null;}
        const size = DB.item(id)?.fish?.size ?? 1;
        const len = 8 + size*6, wid = len*0.42;
        const g = this.scene.add.graphics();
        g.fillStyle(0x0a1a28, 0.4)
         .fillEllipse(0, 0, len, wid)
         .fillTriangle(-len/2+1, 0, -len/2-wid*0.9, -wid*0.55, -len/2-wid*0.9, wid*0.55);
        const p = this._randPt();
        g.setPosition(p.x, p.y).setAngle(Math.random()*360);
        this._layer.add(g);
        const s = {id, size, g};
        this._shadows.push(s);
        this._wander(s);
        return s;
    }

    // 游到水面裡另一點，停一下再游
    _wander(s)
    {
        const tweens = this.scene.tweens, g = s.g;
        const to = this._randPt();
        const dist = Math.hypot(to.x - g.x, to.y - g.y);
        const ang = Phaser.Math.RadToDeg(Math.atan2(to.y - g.y, to.x - g.x));
        const turn = Phaser.Math.Angle.ShortestBetween(g.angle, ang);
        tweens.add({targets:g, angle:g.angle + turn, duration:300 + Math.abs(turn)*3, ease:'Sine.easeInOut'});
        s.tw = tweens.add({targets:g, x:to.x, y:to.y, duration:Math.max(400, dist / SPEED * 1000), ease:'Sine.easeInOut',
                           delay:150, onComplete:()=>{s.tw = tweens.add({targets:g, delay:500 + Math.random()*2000, duration:1,
                                                                         alpha:g.alpha, onComplete:()=>this._wander(s)});}});
    }

    //------------------------------------------------------
    //  釣魚
    //------------------------------------------------------
    _onAct(taker)
    {
        if(!taker?.isPlayer || this._angler) {return;}
        const {send} = this.ctx;
        const isRod = (e)=>DB.item(e?.id)?.cat_sub?.includes('rod');
        const eq = taker.findEquip?.(isRod);
        const rod = eq ?? taker.findItem?.(isRod);
        if(!rod) {send('msg', '_fish_need_rod'.lab()); return;}
        const putDown = eq ? null : taker.hold?.(rod.id);
        const spec = DB.item(rod.id)?.rod ?? {};
        taker.aim({range: spec.range ?? 4,
                   valid: (pt)=>this._inWater(pt),
                   pick: (pt)=>this._cast(taker, pt, spec, putDown),
                   cancel: ()=>putDown?.()});
    }

    async _cast(taker, pt, spec, putDown)
    {
        const {root} = this.ctx;
        const f = this._angler = {taker, putDown, x:pt.x - root.x, y:pt.y - root.y};
        taker.face?.(pt);
        await taker.anim_melee?.({pos:pt});
        if(this._angler !== f) {return;}
        f.line = this.scene.add.graphics();
        f.bob = this.scene.add.graphics().fillStyle(0xffffff, 1).fillCircle(0, 0, 3).fillStyle(0xe03030, 1).fillCircle(0, -2, 2.5)
                    .setPosition(f.x, f.y);
        this._layer.add([f.line, f.bob]);
        f.tw = this.scene.tweens.add({targets:f.bob, y:f.y + 1.5, duration:700, yoyo:true, repeat:-1, ease:'Sine.easeInOut'});
        this._drawLine();
        taker.busy({
            speed: spec.speed ?? 150,
            step: ()=>this._fishStep(),
            click: ()=>false,
            stop: (why)=>this._reel(why),
        });
    }

    // 釣線：從拿竿的人(約手的高度)到浮標，座標相對錨點
    _drawLine()
    {
        const {root} = this.ctx, f = this._angler;
        if(!f?.line) {return;}
        const t = f.taker;
        f.line.clear().lineStyle(1, 0xf0f0f0, 0.7).lineBetween(t.x - root.x, t.y - 24 - root.y, f.bob.x, f.bob.y);
    }

    // 每回合一次(步驟 4 才有咬鉤)
    _fishStep()
    {
        this._drawLine();
        return 'go';
    }

    // 收竿：浮標、釣線拿掉，暫拿的魚竿放回去
    _reel(why)
    {
        const f = this._angler;
        if(!f) {return;}
        this._angler = null;
        f.tw?.remove();
        f.bob?.destroy();
        f.line?.destroy();
        f.putDown?.();
        if(why==='cancel' || why==='hurt' || why==='threat') {this.ctx.send('msg', '_fish_stop'.lab());}
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root._setAct(GM.FISH, ()=>GM.EN);
        root.on(GM.FISH, this._onAct.bind(this));

        this._p = DB.prefab(this.ctx.bb.prefab) ?? {};
        this._geo = this._poly();
        this._shadows = [];
        this._layer = this.scene.add.container(0, 0);
        root.putUnder?.(this._layer);
        if(this._geo) {for(let i=0; i<(this._p.shadows ?? 3); i++) {this._spawn();}}

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.inWater = this._inWater.bind(this);
        this.addRt('fishShadows', {get:()=>this._shadows.map(({id, size, g})=>({id, size, x:root.x + g.x, y:root.y + g.y}))});
    }
}
