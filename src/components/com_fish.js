import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
const _tag = 'fish';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : fish
// 功能 : 水域(usage pond，docs/fishing.md)：水面範圍、魚影
//  水面＝prefab 的 hoverPoly(相對錨點)，沒有＝zone 方框
//  魚種表＝prefab 最上層手寫的 fish:[{id, w, time?}]（item.json 的魚、權重、time 'day'/'night' 選填）；不在 CAPS.pf(場景分頁沒有這種表單)
//  shadows＝同時幾條魚影(預設 3)；魚影大小看魚的 item.json fish.size(1～3)
//  魚影照真實時間在水面裡慢慢游(純外觀，不跟回合)
//  釣魚：包包或手上有魚竿(cat_sub rod，item.json rod:{range 格, speed ms/回合}) → 拿出來 → taker.aim() 點水面 → 揮竿、浮標 → taker.busy()
//--------------------------------------------------
const DAY = [6, 18];    // 白天的小時 [起, 迄)
const SPEED = 18;       // 魚影游的速度 px/s
const MARGIN = 10;      // 魚影離水邊至少幾 px
const NOTICE = 56;      // 浮標多近的魚影會注意到 px
const NOTICE_P = 0.25;  // 貼著浮標時每回合注意到的機率(越遠越低，NOTICE 外＝0)
const SPEED_NOTICE = 30;// 注意到之後游過去的速度 px/s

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
                   pick: (pt)=>this._cast(taker, pt, {...spec, id:rod.id}, putDown),
                   cancel: ()=>putDown?.()});
    }

    async _cast(taker, pt, spec, putDown)
    {
        const {root} = this.ctx;
        const f = this._angler = {taker, putDown, rod:spec.id, tip:DB.item(spec.id)?.equip?.tip, x:pt.x - root.x, y:pt.y - root.y};
        taker.face?.(pt);
        await taker.anim_melee?.({pos:pt});
        if(this._angler !== f) {return;}
        f.line = this.scene.add.graphics();
        f.bob = this.scene.add.graphics().fillStyle(0xffffff, 1).fillCircle(0, 0, 3).fillStyle(0xe03030, 1).fillCircle(0, -2, 2.5)
                    .setPosition(f.x, f.y);
        this._layer.add([f.line, f.bob]);
        f.tw = this.scene.tweens.add({targets:f.bob, y:f.y + 1.5, duration:700, yoyo:true, repeat:-1, ease:'Sine.easeInOut'});
        this._drawLine();
        this.scene.events.on('update', this._drawLine, this);
        taker.busy({
            speed: spec.speed ?? 150,
            step: ()=>this._fishStep(),
            click: ()=>this._click(),
            stop: (why)=>this._reel(why),
        });
    }

    // 釣線：從竿頭(item.json equip.tip＝噴發點，魚竿圖上的比例 [u,v]，沒寫＝上緣中間；拿不到＝約手的高度)到浮標，每幀畫，座標相對錨點
    _drawLine()
    {
        const {root} = this.ctx, f = this._angler;
        if(!f?.line?.active) {return;}
        const t = f.taker;
        const p = t.itemTip?.(f.rod, f.tip) ?? {x:t.x, y:t.y - 24};
        f.line.clear().lineStyle(1, 0xf0f0f0, 0.7).lineBetween(p.x - root.x, p.y - root.y, f.bob.x, f.bob.y);
    }

    // 注意／咬鉤的擲骰(測試可以換掉 com._roll)
    _roll() {return Math.random();}

    // 每回合一次：沒魚上門＝附近的魚影擲骰注意浮標(越近越容易)；游到了＝試探幾下，再照魚種的 bite 擲骰咬鉤
    async _fishStep()
    {
        const f = this._angler;
        if(!f?.bob) {return 'go';}
        this._drawLine();
        this._checkRespawn();
        const e = f.fish;
        if(!e) {this._notice(f); return 'go';}
        if(e.phase !== 'nibble') {return 'go';}
        if(e.nibbles > 0) {e.nibbles--; this._nibble(f); return 'go';}
        if(this._roll() >= (DB.item(e.s.id)?.fish?.bite ?? 0.3)) {this._nibble(f); return 'go';}
        await this._bite(f);
        return 'done';
    }

    _notice(f)
    {
        let best = null;
        for(const s of this._shadows)
        {
            const d = Math.hypot(s.g.x - f.x, s.g.y - f.y);
            if(d < NOTICE && (!best || d < best.d)) {best = {s, d};}
        }
        if(!best || this._roll() >= NOTICE_P * (1 - best.d / NOTICE)) {return;}
        const s = best.s, g = s.g, tweens = this.scene.tweens;
        tweens.killTweensOf(g);
        const ang = Math.atan2(f.y - g.y, f.x - g.x), stop = (8 + s.size*6)/2 + 3;
        const to = {x:f.x - Math.cos(ang)*stop, y:f.y - Math.sin(ang)*stop};
        const e = f.fish = {s, phase:'approach', nibbles:1 + Math.floor(this._roll()*2)};
        const deg = Phaser.Math.RadToDeg(ang);
        tweens.add({targets:g, angle:g.angle + Phaser.Math.Angle.ShortestBetween(g.angle, deg), duration:250});
        tweens.add({targets:g, x:to.x, y:to.y, duration:Math.max(300, Math.hypot(to.x - g.x, to.y - g.y) / SPEED_NOTICE * 1000),
                    ease:'Sine.easeInOut', onComplete:()=>{if(f.fish === e) {e.phase = 'nibble';}}});
    }

    // 試探：浮標點一下、魚影往前碰一下
    _nibble(f)
    {
        const tweens = this.scene.tweens, g = f.fish.s.g;
        tweens.add({targets:f.bob, y:f.y + 2.5, duration:90, yoyo:true});
        tweens.add({targets:g, x:g.x + (f.x - g.x)*0.3, y:g.y + (f.y - g.y)*0.3, duration:90, yoyo:true});
    }

    // 咬鉤：回合停住、浮標沉下去，真實時間 window ms 內點畫面＝拉竿(釣到)，沒點＝魚跑掉；回傳釣到沒有
    async _bite(f)
    {
        const {send} = this.ctx, s = f.fish.s;
        const win = DB.item(s.id)?.fish?.window ?? 1200;
        f.tw?.pause();
        this.scene.tweens.add({targets:f.bob, y:f.y + 4, alpha:0.5, duration:120});
        f.taker.pop?.('❗', {duration:-1});
        send('msg', '_fish_bite'.lab());
        const hooked = await new Promise((res)=>{
            f.biting = res;
            f.timer = setTimeout(()=>res(false), win);
        });
        clearTimeout(f.timer);
        f.biting = null;
        f.taker.pop?.();
        if(this._angler !== f) {return false;}
        if(hooked) {this._catch(f);}
        else {send('msg', '_fish_escape'.lab()); this._flee(s);}
        f.fish = null;
        return hooked;
    }

    _click()
    {
        const f = this._angler;
        if(!f?.biting) {return false;}
        f.biting(true);
        return true;
    }

    _catch(f)
    {
        const {root, send} = this.ctx, s = f.fish.s;
        f.taker.receive?.({id:s.id, count:1});
        send('msg', '_fish_get'.lab({item:DB.item(s.id)?.lab ?? s.id}));
        this._remove(s);
        this._respawns.push(TimeSystem.timeAfter(this._p.respawn ?? 120));
        root.save?.();
    }

    _remove(s)
    {
        this.scene.tweens.killTweensOf(s.g);
        s.g.destroy();
        this._shadows = this._shadows.filter(x=>x !== s);
    }

    // 跑掉：快速游開一段再照常游
    _flee(s)
    {
        const g = s.g, tweens = this.scene.tweens;
        tweens.killTweensOf(g);
        const to = this._randPt();
        tweens.add({targets:g, x:to.x, y:to.y, duration:450, ease:'Quad.easeOut',
                    angle:g.angle + Phaser.Math.Angle.ShortestBetween(g.angle, Phaser.Math.RadToDeg(Math.atan2(to.y - g.y, to.x - g.x))),
                    onComplete:()=>{if(g.active) {this._wander(s);}}});
    }

    // 收竿：浮標、釣線拿掉，暫拿的魚竿放回去；游過來的魚影回去照常游
    _reel(why)
    {
        const f = this._angler;
        if(!f) {return;}
        this._angler = null;
        this.scene.events.off('update', this._drawLine, this);
        if(f.biting) {clearTimeout(f.timer); f.biting(false); f.taker.pop?.();}
        if(f.fish?.s.g.active) {this.scene.tweens.killTweensOf(f.fish.s.g); this._wander(f.fish.s);}
        f.tw?.remove();
        f.bob?.destroy();
        f.line?.destroy();
        f.putDown?.();
        if(why==='cancel' || why==='hurt' || why==='threat') {this.ctx.send('msg', '_fish_stop'.lab());}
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
        root.on(GM.FISH, this._onAct.bind(this));

        this._p = DB.prefab(this.ctx.bb.prefab) ?? {};
        this._geo = this._poly();
        this._shadows = [];
        this._respawns = [];
        this._layer = this.scene.add.container(0, 0);
        root.putUnder?.(this._layer);
        if(this._geo) {for(let i=0; i<(this._p.shadows ?? 3); i++) {this._spawn();}}

        // 每分鐘(遊戲時間)檢查魚影重生；場景關掉時 Phaser 直接 destroy、不會走 unbind，要自己取消
        const tick = ()=>this._checkRespawn();
        TimeSystem.register(tick);
        this.scene.events.once('shutdown', ()=>TimeSystem.unregister(tick));

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.inWater = this._inWater.bind(this);
        this.addRt('fishShadows', {get:()=>this._shadows.map(({id, size, g})=>({id, size, x:root.x + g.x, y:root.y + g.y}))});
    }

    // 只在有魚被釣走(還沒補回來)時存：剩幾條＋每條補回來的時間；種類下次進地圖重抽
    load(data)
    {
        const d = data?.[_tag];
        if(!d || !this._geo) {return;}
        while(this._shadows.length > (d.n ?? this._shadows.length)) {this._remove(this._shadows[this._shadows.length - 1]);}
        this._respawns = [...(d.respawns ?? [])];
        this._checkRespawn();
    }

    save() {return this._respawns.length ? {[_tag]:{n:this._shadows.length, respawns:this._respawns}} : {};}
}
