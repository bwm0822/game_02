import DB from '../data/db.js'
import {GM} from './setting.js'
import {playParticle} from './particle.js'
import {luckRate} from './level.js'
import {FishBar, barSpec, FLASH} from './fishbar.js'
import Utility from './utility.js'
import AudioManager from '../manager/audio.js'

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
const FLEE = {min:50, max:60, spread:35, ms:600, turn:150};  // 跑掉：竄多遠 px、背對浮標左右偏幾度、多久 ms、轉身 ms

// 竿子的動作(anim.json，試穿的動畫分頁調影格)：cast 甩完停在持竿姿勢、pull 停在舉竿姿勢，都等 anim_end()
const ANIM = {cast:'fish-cast', reel:'fish-reel', pull:'fish-pull'};
const TILT = {idle:1.5, nibble:6, bite:12, shake:2.5};  // 等魚時手腕多轉幾度：平常晃、試探點一下、咬鉤往下沉＋抖
const HANG = 24;        // 釣到的魚掛在竿頭下面幾 px
const BAR_Y = -58;      // 拉竿的 bar 在頭上，離錨點幾 px
const SHOW = 500;       // 魚在身前盪、展示多久 ms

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
        this._angler?.taker.stopBusy?.('gone');
        this._end(this._angler);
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
                   valid: (pt)=>this.inWater(pt) && !this._covered?.(pt) && !this._hull(pt),
                   pick: (pt)=>this._cast(taker, pt, {...spec, id:rod.id}, putDown),
                   cancel: ()=>putDown?.()});
    }

    // 船底下(自己坐的也是)不能拋
    _hull(pt)
    {
        const {map} = this.scene;
        return !!map?.waterTaken?.(...map.worldToTile(pt.x, pt.y));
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

    // 拋竿：揮竿(hit＝放線)→ 浮標從竿頭飛到落點 → taker.busy()；落水前鎖住操作，受傷＝中斷
    async _cast(taker, pt, spec, putDown)
    {
        const o = this._origin();
        const f = this._angler = {taker, putDown, rod:spec.id, tip:DB.item(spec.id)?.equip?.tip, x:pt.x - o.x, y:pt.y - o.y};
        f.hurt = ()=>{if(f.lock) {this._stopped(f);}};
        taker.on?.(GM.EVT.DAMAGE, f.hurt);
        this._lock(f);
        taker.face?.(pt);
        await taker.anim_play?.(ANIM.cast);
        if(f.over) {return;}
        const from = this._tipAt(f);
        f.line = this.scene.add.graphics();
        f.bob = this.scene.add.graphics().fillStyle(0xffffff, 1).fillCircle(0, 0, 3).fillStyle(0xe03030, 1).fillCircle(0, -2, 2.5)
                    .setPosition(from.x, from.y);
        this._lift(f);
        f.tick = ()=>this._tick(f);
        this.scene.events.on('update', f.tick);
        await this._fly(f, ()=>f);
        this._top.add([f.line, f.bob]);
        f.air.destroy();
        f.air = null;
        f.tw = this.scene.tweens.add({targets:f.bob, y:f.y + 1.5, duration:700, yoyo:true, repeat:-1, ease:'Sine.easeInOut'});
        this._ring(f, GM.RIPPLE.BIG);
        AudioManager.startSfx(GM.SFX.FISH_PLOP, this.scene);
        f.wait = true;
        f.lock = false;
        taker.busy({
            speed: spec.speed ?? 150,
            step: ()=>this._fishStep(),
            click: ()=>this._click(),
            stop: (why)=>this._reel(why),
        });
    }

    _lock(f) {f.lock = true; f.taker.bb.sta = GM.ST.ACTION;}

    // 釣線、浮標在空中時排到角色前面(平常在水面上、角色後面)
    _lift(f)
    {
        const o = this._origin();
        f.air = this.scene.add.container(o.x, o.y).setDepth(f.taker.outerDepth + 0.5);
        f.air.add([f.line, f.bob]);
    }

    // 竿頭(item.json equip.tip＝噴發點，魚竿圖上的比例 [u,v]，沒寫＝上緣中間；拿不到＝約手的高度)，相對錨點
    _tipAt({taker:t, rod, tip})
    {
        const o = this._origin(), p = t.itemTip?.(rod, tip) ?? {x:t.pos.x, y:t.pos.y - 24};
        return {x:p.x - o.x, y:p.y - o.y};
    }

    // 浮標沿拋物線飛到 to()(會動的點)；中途結束(f.over)就不會 resolve
    _fly(f, to)
    {
        const {x, y} = f.bob, d = Math.hypot(to().x - x, to().y - y), arc = 14 + d*0.2, p = {u:0};
        return new Promise((res)=>{
            f.fly = this.scene.tweens.add({targets:p, u:1, duration:Phaser.Math.Clamp(250 + d*1.6, 300, 520), onComplete:()=>res(),
                onUpdate:()=>{const b = to(); f.bob.setPosition(x + (b.x - x)*p.u, y + (b.y - y)*p.u - arc*4*p.u*(1 - p.u));}});
        });
    }

    // 每幀：竿子照魚的反應轉 → 掛著的魚跟著竿頭盪 → 釣線
    _tick(f)
    {
        if(!f.line?.active) {this.scene.events.off('update', f.tick); return;}
        f.bar?.tick();
        const now = this.scene.time.now;
        if(f.wait) {f.taker.anim_tilt?.(this._tilt(f, now));}
        if(f.hang)
        {
            const t = (now - f.hang)/1000, a = -0.6*(f.taker.faceDir?.() || 1)*Math.sin(t*10)*Math.exp(-3*t), p = this._tipAt(f);
            f.bob.setPosition(p.x + Math.sin(a)*HANG, p.y + Math.cos(a)*HANG);
        }
        if(f.prize && !f.free) {f.prize.setPosition(f.bob.x, f.bob.y + 2).setAngle(f.rest + Math.sin(now/28)*14*(f.hang ? Math.exp((f.hang - now)/250) : 1));}
        const p = this._tipAt(f);
        f.line.clear().lineStyle(1, 0xf0f0f0, 0.7).lineBetween(p.x, p.y, f.bob.x, f.bob.y);
    }

    _tilt(f, now)
    {
        if(f.biting || f.bar) {return TILT.bite*Math.min(1, (now - f.bite)/120) + TILT.shake*Math.sin(now/22);}
        const u = (now - (f.nib ?? -Infinity))/200;
        return TILT.idle*Math.sin(now/650) + (u < 1 ? TILT.nibble*Math.sin(Math.PI*u) : 0);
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
        if(this._roll() >= luckRate(DB.item(e.s.id)?.fish?.bite ?? 0.3, f.taker.total?.luk)) {this._nibble(f); return 'go';}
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
        f.nib = this.scene.time.now;
        this._ring(f, GM.RIPPLE.SMALL);
        tweens.add({targets:f.bob, y:f.y + 2.5, duration:90, yoyo:true});
        tweens.add({targets:g, x:g.x + (f.x - g.x)*0.3, y:g.y + (f.y - g.y)*0.3, duration:90, yoyo:true});
    }

    // 咬鉤：回合停住、浮標沉下去，真實時間 window ms 內點畫面＝出現 bar(_fight)，沒點＝魚跑掉；回傳釣到沒有
    async _bite(f)
    {
        const s = f.fish.s;
        const win = DB.item(s.id)?.fish?.window ?? 1200;
        f.tw?.pause();
        this._ring(f, GM.RIPPLE.BIG, 2);
        this.scene.tweens.add({targets:f.bob, y:f.y + 4, alpha:0.5, duration:120});
        f.taker.pop?.('st-alert', {duration:-1});
        this._send('msg', '_fish_bite'.lab());
        f.bite = this.scene.time.now;
        const tug = AudioManager.startSfx(GM.SFX.FISH_TUG, this.scene);
        let hooked = await new Promise((res)=>{
            f.biting = res;
            f.timer = setTimeout(()=>res(false), win);
        });
        clearTimeout(f.timer);
        f.biting = null;
        f.taker.pop?.();
        if(hooked && !f.out && !f.over) {hooked = await this._fight(f);}
        tug?.stop();
        if(f.out || f.over) {return false;}
        if(hooked) {this._catch(f);}
        else {this._send('msg', '_fish_escape'.lab()); this._flee(s, f);}
        f.fish = null;
        if(f.bar) {await Utility.delay(FLASH); this._dropBar(f);}
        return hooked;
    }

    // 頭上的 bar：浮標在有效區裡時點＝釣到，點歪／有效區縮完＝跑掉(中斷＝null)
    _fight(f)
    {
        const {taker:t} = f;
        const spec = barSpec(DB.item(f.fish.s.id)?.fish?.bar, DB.item(f.rod)?.rod, t.total?.luk);
        f.bar = new FishBar(this.scene, spec, ()=>({x:t.pos.x + (t.view?.pivot?.x ?? 0), y:t.pos.y + (t.view?.y ?? 0) + BAR_Y}));
        return f.bar.result;
    }

    _dropBar(f)
    {
        f.bar?.destroy();
        f.bar = null;
    }

    _click()
    {
        const f = this._angler;
        if(f?.bar) {f.bar.click(); return true;}
        if(!f?.biting) {return false;}
        f.biting(true);
        return true;
    }

    // 拉竿成功：魚馬上進包包(裝不下掉在腳邊)，收竿動作之後只是表演，被打斷也不會不見
    _catch(f)
    {
        const {id} = f.fish.s;
        this._ring(f, GM.RIPPLE.BIG, 2);
        const left = f.taker.receive?.({id, count:1}) ?? 0;
        f.got = {id, drop:left > 0};
        this.remove(f.fish.s);
        this._onCatch?.(id);
    }

    // 魚到手：跳訊息；裝不下的這時才掉出來
    _tell(f)
    {
        const {got, taker} = f;
        if(!got || got.told) {return;}
        got.told = true;
        if(got.drop) {taker.ctx.dropItem?.({id:got.id, count:1});}
        this._send('msg', '_fish_get'.lab({item:DB.item(got.id)?.lab ?? got.id}));
    }

    // 跑掉：背對浮標竄一小段再照常游；沒地方竄＝直接照常游
    _flee(s, from)
    {
        const g = s.g, tweens = this.scene.tweens;
        tweens.killTweensOf(g);
        const to = this._fleePt(g, from);
        if(!to) {this._wander(s); return;}
        const ang = Phaser.Math.RadToDeg(Math.atan2(to.y - g.y, to.x - g.x));
        tweens.add({targets:g, angle:g.angle + Phaser.Math.Angle.ShortestBetween(g.angle, ang), duration:FLEE.turn});
        tweens.add({targets:g, x:to.x, y:to.y, duration:FLEE.ms, ease:'Quad.easeOut', onComplete:()=>{if(g.active) {this._wander(s);}}});
    }

    // 竄去哪裡：前面是岸＝往兩側換角度(不超過 90 度，不會穿過浮標)，都不行再縮短；null＝沒地方去
    _fleePt(g, from)
    {
        const {min, max, spread} = FLEE, rad = Phaser.Math.DegToRad;
        const away = Math.atan2(g.y - from.y, g.x - from.x), skew = (Math.random()*2 - 1)*spread, far = min + Math.random()*(max - min);
        const turns = [skew, ...[20, 40, 60, 80].flatMap(a=>skew < 0 ? [-a, a] : [a, -a])];
        for(const k of [1, 0.7, 0.4])
        {
            for(const a of turns)
            {
                const d = far*k, dx = Math.cos(away + rad(a)), dy = Math.sin(away + rad(a));
                if(this._swimmable(g, dx, dy, d)) {return {x:g.x + dx*d, y:g.y + dy*d};}
            }
        }
        return null;
    }

    _swimmable(g, dx, dy, d)
    {
        for(let r=6; r<d; r+=6) {if(!this._inside(g.x + dx*r, g.y + dy*r, 4)) {return false;}}
        return this._inside(g.x + dx*d, g.y + dy*d, MARGIN);
    }

    // 停止等魚(COM_Busy 的 stop)：游過來的魚影回去照常游；自己收、釣完＝播收竿，其他(受傷、敵人、存檔…)＝馬上收掉
    _reel(why)
    {
        const f = this._angler;
        if(!f || f.out || f.over) {return;}
        f.out = true;
        f.wait = false;
        if(f.biting) {clearTimeout(f.timer); f.biting(false); f.taker.pop?.();}
        this._dropBar(f);
        if(f.fish?.s.g.active) {this.scene.tweens.killTweensOf(f.fish.s.g); this._wander(f.fish.s);}
        if(why==='cancel' && !f.got) {this._send('msg', '_fish_stop'.lab());}
        if(why==='cancel' || why==='done') {this._outro(f);}
        else if(why==='hurt' || why==='threat') {this._stopped(f);}
        else {this._end(f);}
    }

    _stopped(f)
    {
        if(f.over) {return;}
        if(!f.got) {this._send('msg', '_fish_stop'.lab());}
        this._end(f);
    }

    // 收竿的動作：沒魚＝浮標飛回竿頭；有魚＝破水甩上來、在身前盪幾下、收進包包
    async _outro(f)
    {
        const {taker, got} = f;
        this._lock(f);
        await taker.anim_play?.(got ? ANIM.pull : ANIM.reel);
        if(f.over) {return;}
        this.scene.tweens.killTweensOf(f.bob);
        f.bob.setAlpha(1);
        this._lift(f);
        if(got) {this._hook(f);}
        await this._fly(f, ()=>{const p = this._tipAt(f); return got ? {x:p.x, y:p.y + HANG} : p;});
        if(got)
        {
            f.hang = this.scene.time.now;
            await this._wait(f, SHOW);
            const o = this._origin();
            f.free = true;
            await new Promise((res)=>{f.fly = this.scene.tweens.add({targets:f.prize, x:taker.pos.x - o.x, y:taker.pos.y - o.y - 6, scale:f.prize.scale*0.4, alpha:0.2, duration:160, ease:'Quad.easeIn', onComplete:()=>res()});});
            this._tell(f);
        }
        this._clear(f);
        taker.anim_end?.();
        await taker.anim_done?.();
        this._end(f);
    }

    _wait(f, ms) {return new Promise((res)=>{f.timer2 = this.scene.time.delayedCall(ms, res);});}

    // 線尾掛上釣到的魚：道具自己的圖，嘴巴(item.json fish.mouth，圖上的比例 [u,v]，沒寫＝右緣中間)朝上；大小照 fish.size
    _hook(f)
    {
        const dat = DB.item(f.got.id), [key, frame] = (dat?.equip?.sprite ?? dat?.icon ?? '').split(':');
        const [u, v] = dat?.fish?.mouth ?? [1, 0.5], o = this._origin();
        const sp = f.prize = this.scene.add.sprite(f.bob.x, f.bob.y, key, frame).setOrigin(u, v).setPipeline('Light2D');
        sp.setScale((dat?.equip?.scale ?? 0.6) * (0.75 + 0.25*(dat?.fish?.size ?? 1)));
        f.rest = 90 - Phaser.Math.RadToDeg(Math.atan2((0.5 - v)*sp.height, (0.5 - u)*sp.width));
        sp.setAngle(f.rest);
        f.air.add(sp);
        playParticle(this.scene, DB.particle('splash'), {x:o.x + f.x, y:o.y + f.y});
        this._ring(f, GM.RIPPLE.BIG);
    }

    _clear(f)
    {
        if(f.tick) {this.scene.events.off('update', f.tick);}
        this._dropBar(f);
        f.fly?.remove();
        f.timer2?.remove();
        if(f.bob) {this.scene.tweens.killTweensOf(f.bob);}
        [f.prize, f.bob, f.line, f.air].forEach((g)=>g?.destroy());
        f.prize = f.bob = f.line = f.air = null;
    }

    // 全部收掉：畫面上的東西、暫拿的魚竿、鎖住的操作
    _end(f)
    {
        if(!f || f.over) {return;}
        f.over = true;
        if(this._angler === f) {this._angler = null;}
        const {taker} = f;
        taker.off?.(GM.EVT.DAMAGE, f.hurt);
        this._tell(f);
        this._clear(f);
        taker.anim_end?.();
        f.putDown?.();
        if(f.lock && taker.bb.sta === GM.ST.ACTION) {taker.bb.sta = GM.ST.IDLE;}
    }
}
