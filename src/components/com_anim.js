import Com from './com.js'
import {GM} from '../core/setting.js'
import DB from '../data/db.js'
import {dirTo, animTrack, setRest, poseAt, trackEnd, animFx, animSfx} from '../core/pose.js'
import {playParticle} from '../core/particle.js'
import AudioManager from '../manager/audio.js'
const _tag = 'anim';
const IDLE_BREATH = false;  // idle 呼吸動畫暫時關掉（比對遊戲跟試穿的比例時會干擾）

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : anim
// 功能 :
//  1. 負責角色的動畫，如 : idle、walk...
//  2. 會用到 view 元件
//--------------------------------------------------

export class COM_Anim extends Com
{
    get tag() {return _tag;}  // 回傳元件的標籤
    get scene() {return this._root.scene;}


    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _idle(on)
    {
        const {root} = this.ctx;
        const view = root.view;
        if(!view) {return;}   // 判斷 this.view ，以避免在地圖上出錯
        if(on && IDLE_BREATH)
        {
            if(!this._twIdle)
            {
                this._twIdle = this.scene.tweens.add({
                        targets: view.shape,
                        scaleY: {from:1, to:1.05},
                        ease: 'sine.inOut',
                        duration: 600,
                        yoyo: true,
                        loop: -1,
                    });
            }
        }
        else
        {
            if(this._twIdle) {this._twIdle.stop(); this._twIdle=null;}
        }
    }

    _walk(duration)
    {
        const {root} = this.ctx;
        const view = root.view;
        this.scene.tweens.add({
            targets: view.shape,
            angle: {from: -10, to: 10},
            ease: 'sine.inOut',
            duration: duration,
            yoyo: true,
            onComplete: () => { view.shape.angle = 0; },
        });
    }

    // 同一個 shape 的位移表演(前撲/後座/擊退)共用一個 tween 槽：新的蓋掉舊的，
    // _base 只在沒有位移進行中時記錄，避免從偏移中的位置當成原位而累積漂移
    _offset(dx, dy, {duration, ease})
    {
        const shape = this.ctx.root.view?.shape;
        if(!shape) {return Promise.resolve();}
        if(!this._twPos) {this._base = {x:shape.x, y:shape.y};}
        this._twPos?.stop();
        if(dx!==0 || dy!==0) {shape.setPosition(this._base.x, this._base.y);}
        return new Promise((resolve)=>{
            const tw = this.scene.tweens.add({
                targets: shape,
                x: this._base.x + dx,
                y: this._base.y + dy,
                duration: duration,
                ease: ease,
                onComplete: ()=>{
                    if(dx===0 && dy===0 && this._twPos===tw) {this._twPos=null;}
                    resolve(true);
                },
                onStop: ()=>resolve(false),   // 被新的位移蓋掉，呼叫端不該再接 _rest，不然會把新的也停掉
            });
            this._twPos = tw;
        });
    }

    _lunge(pt, dist, {duration=100, ease='cubic.in'}={})
    {
        const {root} = this.ctx;
        const ang = Math.atan2(pt.y-root.pos.y, pt.x-root.pos.x);
        return this._offset(Math.cos(ang)*dist, Math.sin(ang)*dist, {duration, ease});
    }

    _rest({duration=150, ease='quad.out'}={})
    {
        if(!this._twPos) {return Promise.resolve();}
        return this._offset(0, 0, {duration, ease});
    }

    _flash(duration=80)
    {
        const shape = this.ctx.root.view?.shape;
        if(!shape) {return;}
        const view = this.ctx.root.view, sps = view.sprites;
        sps.forEach(sp=>sp.setTintFill?.(0xffffff));
        this._twFlash?.remove();
        this._twFlash = this.scene.time.delayedCall(duration, ()=>{
            if(view.restoreTint) {view.restoreTint();} else {sps.forEach(sp=>sp.clearTint?.());}
            this._twFlash = null;
        });
    }

    async _hit(attacker)
    {
        if(this._dead) {return;}
        this._flash();
        if(this.ctx.root.fxHit?.() || !attacker) {return;}
        const {root} = this.ctx;
        const [p, a] = [root.pos, attacker.pos];
        if(p.x===a.x && p.y===a.y) {return;}
        const pt = {x:p.x*2-a.x, y:p.y*2-a.y};
        if(await this._lunge(pt, 6, {duration:60, ease:'quad.out'}))
        {
            await this._rest({duration:120, ease:'quad.inOut'});
        }
    }

    _dirTo(pt)
    {
        const {root} = this.ctx;
        return dirTo(pt.x-root.pos.x, pt.y-root.pos.y, Math.sign(root.view.shape.scaleX) || 1);
    }

    _place(sp, {x, y, angle}) {sp.setAngle(angle).setPosition(x, y);}

    // 時間軸 from→to(ms) 線性推進，緩動在 poseAt 裡算；被 _stop 打斷回傳 false
    _seg(run, from, to)
    {
        this._fxAt(run, from);
        if(to<=from) {return Promise.resolve(this._run===run);}
        const proxy = {ms:from};
        return new Promise((resolve)=>{
            run.tw = this.scene.tweens.add({
                targets: proxy,
                ms: to,
                duration: to - from,
                onUpdate: ()=>{
                    this._place(run.sp, poseAt(run.track, proxy.ms));
                    if(run.other) {this._place(run.other.sp, poseAt(run.other.track, proxy.ms));}
                    this._fxAt(run, proxy.ms);
                },
                onComplete: ()=>{this._fxAt(run, to); resolve(this._run===run);},
                onStop: ()=>resolve(false),
            });
        });
    }

    // anim.fx(core/pose.js 的 animFx)：時間軸到 from 開始噴、到 to 停止發射；release＝hold 動畫沒寫 to，放開之後才停
    _fxAt(run, ms)
    {
        if(this._run!==run) {return;}
        for(const f of run.fx)
        {
            if(!f.on && !f.off && ms >= f.from)
            {
                const {root} = this.ctx;
                f.on = playParticle(this.scene, DB.particle(f.particle), {at:()=>root.view?.handTip?.(run.sp), flipX:root.faceDir?.() < 0}) ?? {stop(){}};
            }
            if(f.on && ms >= f.to && (!f.release || run.released)) {this._fxOff(f);}
        }
        for(const s of run.sfx)
        {
            if(!s.done && ms >= s.from) {s.done = true; s.on = AudioManager.startSfx(s.key, this.scene);}
        }
    }

    _fxOff(f) {f.on?.stop(); f.on = null; f.off = true;}

    _finish(run)
    {
        run.fx.forEach((f)=>this._fxOff(f));
        run.finish();
    }

    _stop()
    {
        const run = this._run;
        this._run = null;
        run?.tw?.stop();
        run?.release();
        if(run) {run.sfx.forEach((s)=>s.on?.stop()); this._finish(run);}
        // 另一隻手直接回原位(下一個動畫不一定用到它)、搬到前面的手腕搬回去
        if(run?.other?.sp.active) {this._place(run.other.sp, this._wristRest(run.other.sp));}
        if(run) {this.ctx.root.view?.liftWrist?.(run.sp, false);}
    }

    _wristRest(sp) {return {x:sp.pivot.x, y:sp.pivot.y, angle:sp.pivot.a};}

    // 播 anim.json 的武器動畫(見 core/pose.js)，動的是拿武器那隻手的手腕節點(view.wrist，手、武器、手套跟著動)；播到 ready 標記先等 ready()(身體位移)做完，
    // 回傳的 Promise 在 hit 標記 resolve(true＝有播)；之後自動播完收回，hold 動畫停在最後一格等 _end()
    _play(id, pt=null, {ready}={})
    {
        const sp = this.ctx.root.view?.wrist;
        const anim = DB.anim(id);
        if(!sp || !anim || this._dead) {return (async()=>{await ready?.(); return false;})();}

        this._stop();
        const dir = pt ? this._dirTo(pt) - (this.ctx.root.view.rig?.angle ?? 0) : 0;
        const pose = (n)=>({x:n.x, y:n.y, angle:n.angle});
        const track = animTrack(anim, pose(sp), this._wristRest(sp), dir);
        // 動畫有 otherKeys：另一隻手自己一條 track
        const osp = anim.otherKeys?.length ? this.ctx.root.view.otherWrist : null;
        const other = osp && {sp:osp, track:animTrack(anim, pose(osp), this._wristRest(osp), dir, anim.otherKeys)};
        const run = {sp, track, other, fx:animFx(anim), sfx:animSfx(anim)};
        const free = new Promise((resolve)=>{run.release = resolve;});
        run.done = new Promise((resolve)=>{run.finish = resolve;});
        this._run = run;
        // 動後手(弓)時整組舉到頭、身體前面，收回播完才搬回(setting.js 的 NODE_DEPTH_ANIM)
        this.ctx.root.view.liftWrist?.(sp, true);

        const [readyAt, hitAt, end] = [anim.ready ?? 0, anim.hit ?? track.end, track.end];
        return new Promise((resolve)=>{
            (async()=>{
                if(!await this._seg(run, 0, readyAt)) {return resolve(false);}
                await ready?.();
                if(this._run!==run || !await this._seg(run, readyAt, hitAt)) {return resolve(false);}
                resolve(true);
                if(!await this._seg(run, hitAt, end)) {return;}
                if(anim.hold) {run.held = true; await free;}
                run.held = false;
                run.released = true;
                setRest(track, this._wristRest(sp));
                if(other) {setRest(other.track, this._wristRest(other.sp));}
                if(this._run===run && await this._seg(run, end, trackEnd(track)))
                {
                    this._run = null;
                    this.ctx.root.view?.liftWrist?.(sp, false);
                    this._finish(run);
                }
            })();
        });
    }

    _end()
    {
        if(!this._run) {return;}
        this._run.held = false;
        this._run.release();
    }

    // 收掉目前的動畫，手馬上回原位(蓄力被打斷)
    _cancel()
    {
        const sp = this._run?.sp;
        this._stop();
        if(sp?.active) {this._place(sp, this._wristRest(sp));}
    }

    // hold 動畫停在最後一格時，手腕多轉 deg 度(每次都從最後一格算，不累加)
    _tilt(deg)
    {
        const run = this._run;
        if(!run?.held) {return;}
        const p = poseAt(run.track, run.track.end);
        this._place(run.sp, {...p, angle:p.angle + deg});
    }

    // 目前這段動畫整個播完(收回結束或被打斷)；沒在播＝馬上
    _done() {return this._run?.done ?? Promise.resolve();}

    // 拿著 id(inHand＝本來就在手上，不然暫拿；null＝空手)面向 target(GameObject) 播 anim，hit 那一刻做 apply()(回傳成不成功)，手收回來才放下；
    // hit 前被打斷＝不做，播不了動畫(沒有手腕、沒這個動畫)＝直接做。期間 sta＝ACTION：點畫面、下指令都不理，
    // 而且排到 target 前面(果樹的 depth 比站旁邊的人大，伸過去的手會被樹蓋住)
    async _use(target, id, anim, apply, {inHand=false}={})
    {
        const {root, bb} = this.ctx, pos = target.pos;
        if(bb.sta === GM.ST.ACTION) {return false;}
        const sta = bb.sta;
        bb.sta = GM.ST.ACTION;
        const putDown = inHand ? null : root.hold?.(id);
        try
        {
            root.face?.(pos);
            if(target.depth >= root.depth) {root.setDepth(target.depth + 0.5);}
            const can = !!(root.view?.wrist && DB.anim(anim));
            if(can && !await root.anim_play(anim, pos)) {return false;}
            const ok = apply();
            if(can) {await root.anim_done();}
            return ok;
        }
        finally
        {
            putDown?.();
            if(!this._dead) {root.updateDepth?.();}
            if(bb.sta === GM.ST.ACTION) {bb.sta = sta;}
        }
    }

    _ondead()
    {
        this._idle(false);
        this._dead = true;
        this._stop();
        const sp = this.ctx.root.view?.wrist;
        if(sp?.active) {this._place(sp, this._wristRest(sp));}
        const o = this.ctx.root.view?.otherWrist;
        if(o?.active) {this._place(o, this._wristRest(o));}
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.anim_idle = this._idle.bind(this);
        root.anim_walk = this._walk.bind(this);
        root.anim_lunge = this._lunge.bind(this);
        root.anim_rest = this._rest.bind(this);
        root.anim_hit = this._hit.bind(this);
        root.anim_play = this._play.bind(this);
        root.anim_end = this._end.bind(this);
        root.anim_cancel = this._cancel.bind(this);
        root.anim_tilt = this._tilt.bind(this);
        root.anim_done = this._done.bind(this);
        root.anim_use = this._use.bind(this);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.ONDEAD, this._ondead.bind(this));
        root.on(GM.EVT.ONREVIVE, ()=>{this._dead = false;});
    }

}