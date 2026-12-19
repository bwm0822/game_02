import DB from '../data/db.js'
import {GM} from './setting.js'

//--------------------------------------------------
// 一片水裡的魚：魚影(照真實時間慢慢游，純外觀)＋釣魚(docs/fishing.md)；manager/pools.js 一池一份
//  座標一律相對 origin()(世界座標)；由水域提供：
//   layer           放魚影、浮標、釣線的 container(原點要在 origin)
//   inside(x,y,m)   點在水裡、離水邊至少 m
//   randPt(from)    水裡隨便一點；from＝要從那裡直直游得過去(凹的水域)
//   send(type,…)    場景事件
//   onCatch(id)     釣走一條之後
//   top             選填，浮標、釣線的 container(沒給＝同 layer)：要蓋過橋面
//   ripple(x,y,size) 選填，水面起一圈漣漪(GM.RIPPLE)
//   covered(pt)     選填，世界座標的點上面有橋，不能拋竿在那裡
//  魚影大小看魚的 item.json fish.size(1～3)
//--------------------------------------------------
const SPEED = 18;       // 魚影游的速度 px/s
export const MARGIN = 10;      // 魚影離水邊至少幾 px
const NOTICE = 56;      // 浮標多近的魚影會注意到 px
const NOTICE_P = 0.25;  // 貼著浮標時每回合注意到的機率(越遠越低，NOTICE 外＝0)
const SPEED_NOTICE = 30;// 注意到之後游過去的速度 px/s

export class FishWater
{
    constructor({scene, layer, top=layer, origin, inside, randPt, send, onCatch, onStep, covered, ripple})
    {
        Object.assign(this, {scene, _layer:layer, _top:top, _covered:covered, _origin:origin, _inside:inside, _randPt:randPt, _send:send, _onCatch:onCatch, _onStep:onStep, _ripple:ripple});
        this._shadows = [];
        this._angler = null;
    }

    get fish() {return this._shadows;}
    get busy() {return !!this._angler;}

    inWater(pt)
    {
        const o = this._origin();
        return this._inside(pt.x - o.x, pt.y - o.y);
    }

    // at＝{x, y, angle?}，沒給＝隨便一點
    spawn(id, at=null)
    {
        const size = DB.item(id)?.fish?.size ?? 1;
        const len = 8 + size*6, wid = len*0.42;
        const g = this.scene.add.graphics();
        g.fillStyle(0x0a1a28, 0.4)
         .fillEllipse(0, 0, len, wid)
         .fillTriangle(-len/2+1, 0, -len/2-wid*0.9, -wid*0.55, -len/2-wid*0.9, wid*0.55);
        const p = at ?? this._randPt();
        g.setPosition(p.x, p.y).setAngle(p.angle ?? Math.random()*360);
        this._layer.add(g);
        const s = {id, size, g};
        this._shadows.push(s);
        this._wander(s);
        return s;
    }

    remove(s)
    {
        this.scene.tweens.killTweensOf(s.g);
        s.g.destroy();
        this._shadows = this._shadows.filter(x=>x !== s);
    }

    destroy()
    {
        this._angler?.taker.stopBusy?.('cancel');
        [...this._shadows].forEach(s=>this.remove(s));
    }

    // 世界座標的魚影清單 [{id, size, x, y}]
    list()
    {
        const o = this._origin();
        return this._shadows.map(({id, size, g})=>({id, size, x:o.x + g.x, y:o.y + g.y}));
    }

    // 釣魚：包包或手上有魚竿(cat_sub rod，item.json rod:{range 格, speed ms/回合}) → 拿出來 → taker.aim() 點水面 → 揮竿、浮標 → taker.busy()
    start(taker)
    {
        if(!taker?.isPlayer || this._angler) {return;}
        const isRod = (e)=>DB.item(e?.id)?.cat_sub?.includes('rod');
        const eq = taker.findEquip?.(isRod);
        const rod = eq ?? taker.findItem?.(isRod);
        if(!rod) {this._send('msg', '_fish_need_rod'.lab()); return;}
        const putDown = eq ? null : taker.hold?.(rod.id);
        const spec = DB.item(rod.id)?.rod ?? {};
        taker.aim({range: spec.range ?? 4,
                   valid: (pt)=>this.inWater(pt) && !this._covered?.(pt),
                   pick: (pt)=>this._cast(taker, pt, {...spec, id:rod.id}, putDown),
                   cancel: ()=>putDown?.()});
    }

    // 游到水面裡另一點，停一下再游
    _wander(s)
    {
        const tweens = this.scene.tweens, g = s.g;
        const to = this._randPt(g);
        const dist = Math.hypot(to.x - g.x, to.y - g.y);
        const ang = Phaser.Math.RadToDeg(Math.atan2(to.y - g.y, to.x - g.x));
        const turn = Phaser.Math.Angle.ShortestBetween(g.angle, ang);
        tweens.add({targets:g, angle:g.angle + turn, duration:300 + Math.abs(turn)*3, ease:'Sine.easeInOut'});
        s.tw = tweens.add({targets:g, x:to.x, y:to.y, duration:Math.max(400, dist / SPEED * 1000), ease:'Sine.easeInOut',
                           delay:150, onComplete:()=>{s.tw = tweens.add({targets:g, delay:500 + Math.random()*2000, duration:1,
                                                                         alpha:g.alpha, onComplete:()=>this._wander(s)});}});
    }

    async _cast(taker, pt, spec, putDown)
    {
        const o = this._origin();
        const f = this._angler = {taker, putDown, rod:spec.id, tip:DB.item(spec.id)?.equip?.tip, x:pt.x - o.x, y:pt.y - o.y};
        taker.face?.(pt);
        await taker.anim_melee?.({pos:pt});
        if(this._angler !== f) {return;}
        f.line = this.scene.add.graphics();
        f.bob = this.scene.add.graphics().fillStyle(0xffffff, 1).fillCircle(0, 0, 3).fillStyle(0xe03030, 1).fillCircle(0, -2, 2.5)
                    .setPosition(f.x, f.y);
        this._top.add([f.line, f.bob]);
        f.tw = this.scene.tweens.add({targets:f.bob, y:f.y + 1.5, duration:700, yoyo:true, repeat:-1, ease:'Sine.easeInOut'});
        this._ring(f, GM.RIPPLE.BIG);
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
        const o = this._origin(), f = this._angler;
        if(!f?.line?.active) {return;}
        const t = f.taker;
        const p = t.itemTip?.(f.rod, f.tip) ?? {x:t.x, y:t.y - 24};
        f.line.clear().lineStyle(1, 0xf0f0f0, 0.7).lineBetween(p.x - o.x, p.y - o.y, f.bob.x, f.bob.y);
    }

    // 浮標旁的漣漪；n＝連著幾圈
    _ring({x, y}, size, n=1)
    {
        for(let i=0; i<n; i++) {this.scene.time.delayedCall(i*220, ()=>this._ripple?.(x, y, size));}
    }

    // 注意／咬鉤的擲骰(測試可以換掉 _roll)
    _roll() {return Math.random();}

    // 每回合一次：沒魚上門＝附近的魚影擲骰注意浮標(越近越容易)；游到了＝試探幾下，再照魚種的 bite 擲骰咬鉤
    async _fishStep()
    {
        const f = this._angler;
        if(!f?.bob) {return 'go';}
        this._drawLine();
        this._onStep?.();
        const e = f.fish;
        if(!e)
        {
            if(Math.random() < GM.RIPPLE.IDLE) {this._ring(f, GM.RIPPLE.SMALL);}
            this._notice(f);
            return 'go';
        }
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
        this._ring(f, GM.RIPPLE.SMALL);
        tweens.add({targets:f.bob, y:f.y + 2.5, duration:90, yoyo:true});
        tweens.add({targets:g, x:g.x + (f.x - g.x)*0.3, y:g.y + (f.y - g.y)*0.3, duration:90, yoyo:true});
    }

    // 咬鉤：回合停住、浮標沉下去，真實時間 window ms 內點畫面＝拉竿(釣到)，沒點＝魚跑掉；回傳釣到沒有
    async _bite(f)
    {
        const s = f.fish.s;
        const win = DB.item(s.id)?.fish?.window ?? 1200;
        f.tw?.pause();
        this._ring(f, GM.RIPPLE.BIG, 2);
        this.scene.tweens.add({targets:f.bob, y:f.y + 4, alpha:0.5, duration:120});
        f.taker.pop?.('❗', {duration:-1});
        this._send('msg', '_fish_bite'.lab());
        const hooked = await new Promise((res)=>{
            f.biting = res;
            f.timer = setTimeout(()=>res(false), win);
        });
        clearTimeout(f.timer);
        f.biting = null;
        f.taker.pop?.();
        if(this._angler !== f) {return false;}
        if(hooked) {this._catch(f);}
        else {this._send('msg', '_fish_escape'.lab()); this._flee(s);}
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
        const s = f.fish.s;
        this._ring(f, GM.RIPPLE.BIG, 2);
        f.taker.receive?.({id:s.id, count:1});
        this._send('msg', '_fish_get'.lab({item:DB.item(s.id)?.lab ?? s.id}));
        this.remove(s);
        this._onCatch?.(s.id);
    }

    // 跑掉：快速游開一段再照常游
    _flee(s)
    {
        const g = s.g, tweens = this.scene.tweens;
        tweens.killTweensOf(g);
        const to = this._randPt(g);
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
        if(why==='cancel' || why==='hurt' || why==='threat') {this._send('msg', '_fish_stop'.lab());}
    }
}
