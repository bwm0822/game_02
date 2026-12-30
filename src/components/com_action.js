import Com from './com.js'
import {Projectile, GroundMark} from '../misc/effs.js'
import {Pic} from '../ui/uicomponents.js'
import Utility from '../core/utility.js'
import {computeDamage} from '../core/combat.js'
import {GM} from '../core/setting.js'
import Battle from '../systems/battle.js'
import {DEBUG} from '../core/debug.js'
import {DEFAULT_ANIM, weaponAnim} from '../core/pose.js'
import {playParticle} from '../core/particle.js'
import Meteors from '../core/meteor.js'
import Nova from '../core/nova.js'
import DB from '../data/db.js'
const _tag = 'action';
const FRONT = 0.5;   // 近戰攻擊期間 depth 墊高(不到一格)，同一排(y 相同)時攻擊者畫在目標上面

//--------------------------------------------------
// 類別 : 元件(component) 
// 標籤 : action
// 功能 :
//  1. 負責角色的動畫，如 : idle、walk...
//  2. 會用到 view、anim 元件
//  3. 提供角色移動、攻擊等行為的 API
//  4. 透過 bb.cACT 來傳遞訊息
//--------------------------------------------------

export class COM_Action extends Com
{

    get tag() {return _tag;}  // 回傳元件的標籤

    get root() {return this._root;}
    get scene() {return this._root.scene;}


    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    // 掌舵＝動的是船(root.carrier)，人跟著；站在甲板上＝人在船的 container 裡動
    _step(pos, duration, ease, {yoyo=false, onYoyo, onUpdate, onComplete}={})
    {
        const {root} = this, p = root.pos, go = root.carrier?.rider===root ? root.carrier : root;
        return new Promise((resolve)=>{
            this.scene.tweens.add({
                targets: go,
                x: go.x + pos.x - p.x,
                y: go.y + pos.y - p.y,
                duration: duration,
                ease: ease,
                yoyo: yoyo,
                //delaycomplete: 1000,
                onYoyo: ()=>{onYoyo?.();onYoyo=null;},  // 讓 onYoyo 只觸發一次
                onUpdate: ()=>{onUpdate?.();},
                onComplete: (tween, targets, gameObject)=>{onComplete?.();resolve();}         
            });
        });
    }

    // 瞄準點：大型目標＝身體上離自己最近那一格的格心
    _aim(target) {return target.aimAt?.(this.root.pos) ?? target.pos;}

    async _moveTo(pt,{duration=200,ease='expo.in'}={})
    {
        if(!pt) {return;}
        const {root,bb}=this.ctx
        if(root.sailing && !this.scene.map.isWater(...this.scene.map.worldToTile(pt.x, pt.y))) {root.disembark();}      // 往岸上走＝下船
        // pt.x=bb.meta.w>32?pt.x+16:pt.x;// 如果格子寬度大於角色寬度，則讓角色的座標對齊到格子中心
        root.face?.(pt);
        root.steer?.(pt);
        const landed = root.deckStep?.(pt);     // 走上／走下甲板：整步都在船的 container 裡走，走完才離開
        root.removeWeight?.();
        root.addWeight?.(pt);
        root.anim_idle?.(false);
        if(!root.sailing) {root.anim_walk?.(duration/2);}
        // await this._step(pt,duration,ease,{onUpdate:this._setLightPos.bind(this)});
        await this._step(pt, duration, ease);
        landed?.();
        root.updateDepth();
    }

    // 武器動畫(anim.json)播到 ready 時前撲，播到 hit 才命中；回傳前撲是否成功(成功才要 anim_rest 收回)
    async _lungeAnim(anim, pt)
    {
        const {root}=this.ctx
        let ok = false;
        await root.anim_play?.(anim, pt, {ready:async()=>{ok = await root.anim_lunge?.(pt, 12, {duration:100, ease:'cubic.in'});}});
        return ok;
    }

    async _attack_Melee(target, onHit, anim=DEFAULT_ANIM.melee)
    {
        const {root}=this.ctx
        const aim = this._aim(target);
        root.face?.(aim);
        root.setDepth(root.y+FRONT);
        const ok = await this._lungeAnim(anim, aim);
        const hit = onHit?.();
        if(ok) {await root.anim_rest?.({duration:150, ease:'quad.out'});}
        await hit;
        root.updateDepth();
    }

    // 斬擊：預設 sweep 動畫(轉向 dirPt)，掃完所有目標同時命中
    async _sweepAttack(targets, dirPt, ability)
    {
        const {root}=this.ctx
        root.face?.(dirPt);
        root.setDepth(root.y+FRONT);
        const ok = await this._lungeAnim(ability?.anim ?? 'sweep', dirPt);
        const hits = targets.map(t=>this._onDamage(t, ability));
        if(ok) {await root.anim_rest?.({duration:150, ease:'quad.out'});}
        await Promise.all(hits);
        root.updateDepth();
    }

    // 舉刀完才直線衝到目標身前(停在目標中心前 20px)，抵達就揮砍，命中後跟擊退同時滑回落點；邏輯格子出發時就佔落點
    async _dashAttack(target, landing, ability)
    {
        const {root} = this.ctx;
        const {x:sx, y:sy} = root.pos;
        const aim = this._aim(target);
        const [tx, ty] = [aim.x, aim.y];
        const len = Math.hypot(tx-sx, ty-sy);
        const reach = Math.max(0, len-20);
        const contact = len ? {x:sx+(tx-sx)/len*reach, y:sy+(ty-sy)/len*reach} : {x:sx, y:sy};
        const onUpdate = ()=>root.setDepth(root.y+FRONT);

        root.face?.(aim);
        onUpdate();
        if(landing.x!==sx || landing.y!==sy) {root.leaveHelm?.();}      // 大船：衝的是人，不是船
        root.removeWeight?.();
        root.addWeight?.(landing);
        root.anim_idle?.(false);
        await root.anim_play?.(ability?.anim ?? 'chop', aim, {ready:()=>this._step(contact, Math.max(60, 60*reach/GM.TILE_W), 'quad.in', {onUpdate})});
        const hit = this._onDamage(target, ability);
        await Promise.all([this._step(landing, 150, 'quad.out', {onUpdate}), hit]);
        root.updateDepth();
    }

    // 沿「自己→目標」方向把目標往後推 tiles 格(真的換格子)，遇到站不上去的格子就停在前一格；在船上的不退
    async _knock(target, tiles)
    {
        if(target.carrier) {return;}
        const map = this.scene.map, me = this.root.pos;
        const [tw,th] = [GM.TILE_W, GM.TILE_H];
        const aim = target.aimAt?.(me) ?? target;
        const [dx, dy] = [(aim.x-me.x)/tw, (aim.y-me.y)/th];
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        if(!m) {return;}
        const [sx, sy] = [Math.round(dx/m), Math.round(dy/m)];   // 量化成 8 方向；衝刺時攻擊者停在目標前不到一格，不能用格數四捨五入

        // 整個身體都要站得下；先拿掉目標自己佔的格子(往自己身上推一格時不會被自己擋)
        let pt = null, from = target.pos;
        target.removeWeight?.();
        for(let i=1; i<=tiles; i++)
        {
            const p = {x:target.x+sx*tw*i, y:target.y+sy*th*i};
            if(!map.isStandable(p, target.bb?.tile) || !map.canStep(from, p, target.bb?.tile)) {break;}
            pt = from = p;
        }
        if(!pt) {target.addWeight?.(); return;}
        target.addWeight?.(pt);
        target.breakWindup?.();
        await new Promise((resolve)=>{
            this.scene.tweens.add({targets:target, x:pt.x, y:pt.y, duration:120, ease:'quad.out', onComplete:resolve});
        });
        target.updateDepth();
    }

    async _attack_Ranged(target, onHit, anim=DEFAULT_ANIM.ranged, trail=null)
    {
        const {root}=this.ctx
        const aim = this._aim(target);
        root.face?.(aim);
        await root.anim_play?.(anim, aim);
        root.anim_lunge?.(aim, -4, {duration:60, ease:'quad.out'})
            ?.then(ok=>ok && root.anim_rest?.({duration:120, ease:'quad.inOut'}));
        const impact = this.scene.map.projectileImpact(root.pos, aim);
        const dest = impact ?? aim;
        const sprite = {img:'arrow', deg:0, trail};
        await new Promise((resolve)=>{
                new Projectile(this.scene, this.root.pos.x, this.root.pos.y, sprite)
                    .shoot( dest.x, dest.y,
                            {onComplete:()=>{if(!impact) {onHit?.();} resolve();}}
                        );
            });
        root.anim_end?.();
    }

    _attack_Spell(target, onHit, sprite)
    {
        const {root}=this.ctx
        const aim = this._aim(target);
        root.face?.(aim);
        const impact = this.scene.map.projectileImpact(root.pos, aim);
        const dest = impact ?? aim;
        return new Promise((resolve)=>{
                new Projectile(this.scene, this.root.pos.x, this.root.pos.y, {...sprite, trail:DB.particle(sprite.particle)})
                    .shoot( dest.x, dest.y,
                            {onComplete:()=>{if(!impact) {onHit?.();} resolve(!impact);}, bias:0}
                        );
            })
    }

    _attack_Fall(target, onHit, sprite)   // 從目標右上方 angle 度(與地平線夾角)、高 dist 處斜落(流星雨用)，跟 _attack_Spell 差在起點不是施法者
    {
        const {angle=90, dist=300, scale} = sprite;
        const aim = this._aim(target);
        const startX = aim.x + dist/Math.tan(Phaser.Math.DegToRad(angle));
        const startY = aim.y - dist;
        const pic = {...sprite, trail:DB.particle(sprite.particle), ...scale && {size:sprite.size*Phaser.Math.FloatBetween(scale[0], scale[1])}};
        return new Promise((resolve)=>{
                new Projectile(this.scene, startX, startY, pic)
                    .shoot( aim.x, aim.y,
                            {onComplete:()=>{onHit?.();resolve(pic.size);}, bias:0}
                        );
            })
    }

    // 隕石(core/meteor.js)：同一套落下的起點跟大小，換成火球包著石頭；砸到地上(onHit 同時)炸開
    async _attack_Meteor(target, onHit, ability)
    {
        const {angle=90, dist=300, scale=[1,1], size=25, img} = this._travel(ability), {map} = this.scene;
        const aim = this._aim(target), [tx, ty] = map.worldToTile(aim.x, aim.y);
        const wid = size*Phaser.Math.FloatBetween(...scale);
        const from = {x:aim.x + dist/Math.tan(Phaser.Math.DegToRad(angle)), y:aim.y - dist};
        const land = map.isBareGround(tx, ty) ? 'ground' : map.isWater(tx, ty) ? 'water' : 'solid';
        const fx = Meteors.of(this.scene);
        await fx.fall({from, to:aim, size:wid, img});
        onHit?.();
        if(ability.mark) {this._leaveMark(ability.mark, aim, wid);}
        await fx.boom(aim, wid, land, ability.meteor, DB.particle(ability.meteor.particle));
    }

    // 法術／落下的投射物飛到 target，打到了就在落點留痕跡
    async _fly(target, onHit, ability)
    {
        const travel = this._travel(ability), aim = this._aim(target);
        const fall = travel.type==='fall';
        if(fall && ability.meteor) {return this._attack_Meteor(target, onHit, ability);}
        const hit = await (fall ? this._attack_Fall(target, onHit, travel) : this._attack_Spell(target, onHit, travel));
        if(ability.mark && hit!==false) {this._leaveMark(ability.mark, aim, (fall && hit) || travel.size);}
    }

    // 地面痕跡(隕石坑)：只留在空地，寬＝投射物大小×scale
    _leaveMark(mark, pos, size=25)
    {
        const {map} = this.scene;
        if(!mark.img || !map.isBareGround(...map.worldToTile(pos.x, pos.y))) {return;}
        new GroundMark(this.scene, pos.x, pos.y, mark, size*(mark.scale ?? 1));
    }

    // 重招打出去(com_windup.js)：victims＝紅格裡所有人，aim＝範圍的中心／線尾，landing＝衝刺、撲擊的落點，swing()＝放開蓄力姿勢，揮到打中那一刻才 resolve
    async _heavyAttack(victims, ability, {aim, landing, swing})
    {
        const {root} = this.ctx;
        const hit = (list=victims)=>Promise.all(list.map(t=>this._onDamage(t, ability)));
        root.face?.(aim);
        if(landing) {await this._leap(landing, ability.scope===GM.LEAP ? 24 : 0);}
        await swing();
        root.setDepth(root.y+FRONT);

        if(ability.scope===GM.LINE && !ability.rush)      // 箭飛到線尾，飛過誰就打到誰
        {
            const from = root.pos, speed = 350;
            const map = this.scene.map, dest = map.projectileImpact(from, aim) ?? aim;
            const fly = new Promise(resolve=>new Projectile(this.scene, from.x, from.y, {img:'arrow', deg:0}).shoot(dest.x, dest.y, {onComplete:resolve, bias:0, speed}));
            const hits = victims.filter(t=>!map.projectileImpact(from, this._aim(t))).map(async t=>{
                const p = this._aim(t);
                await Utility.delay(Math.hypot(p.x-from.x, p.y-from.y)/speed*1000);
                return hit([t]);
            });
            root.anim_end?.();
            await Promise.all([fly, ...hits]);
        }
        else if(ability.scope===GM.AREA)
        {
            const travel = this._travel(ability);
            if(travel && !await this._attack_Spell({pos:aim}, null, travel)) {root.updateDepth(); return;}
            await Promise.all([ability.fx && this._hitFx({...ability, fx:{...ability.fx, img:''}}, null, aim), hit()]);
        }
        else
        {
            if(ability.scope!==GM.LEAP) {this.scene.cameras.main.shake(150, ability.scope===GM.GROUP ? 0.008 : 0.003);}
            await hit();
        }
        root.updateDepth();
    }

    // 整個人移到 pt(邏輯格子出發時就換)，up＝跳多高
    async _leap(pt, up=0)
    {
        const {root} = this.ctx, shape = root.view?.shape, y = shape?.y, len = Math.hypot(pt.x-root.pos.x, pt.y-root.pos.y);
        if(!len) {return;}
        root.clearPath?.();
        root.removeWeight?.();
        root.addWeight?.(pt);
        root.anim_idle?.(false);
        const duration = Math.max(120, 60*len/GM.TILE_W);
        if(up && shape) {this.scene.tweens.add({targets:shape, y:y-up, duration:duration/2, yoyo:true, ease:'quad.out', onComplete:()=>{shape.y = y;}});}
        await this._step(pt, duration, 'quad.in', {onUpdate:()=>root.setDepth(root.y+FRONT)});
    }

    _travel(ability) {return ability.travel;}

    // stage1 施法：施法者身上噴 cast.particle(不等，cast.wait＝先聚氣幾 ms)＋有指定的 cast.img 才跳一下
    _castFx(ability)
    {
        const c = ability.cast;
        playParticle(this.scene, DB.particle(c.particle), {target:this.root});
        if(!c.img) {return c.wait ? Utility.delay(c.wait) : undefined;}
        return this.root.fx?.({icon:c.img});
    }

    async _cast(ability)
    {
        if(ability.cast) {await this._castFx(ability);}
        if(ability.meteor) {await Meteors.of(this.scene).cast(this.root, ability.meteor);}
    }

    // stage3 命中：命中點噴 fx.particle(不等)＋有指定的 fx.img 才跳一下；target 沒有(空格)就在 pos 播
    // 打到角色時 pos＝aimAt(離施法者最近那格)，icon 在它上方 16(身體中段，避開頭上的泡泡／傷害數字)
    _hitFx(ability, target, pos)
    {
        const f = ability.fx;
        playParticle(this.scene, DB.particle(f.particle), {x:pos.x, y:pos.y});
        if(!f.img) {return;}
        const icon = f.img;
        return target ? target.fx?.({icon, x:pos.x-target.pos.x, y:pos.y-target.pos.y-16}) : this._fxAt(pos, icon);
    }

    async _onDamage(target, ability)
    {
        if(!target.bb?.noCombat) {Battle.start();}   // 任何一方發動攻擊，強制進入戰鬥模式(練習木樁除外)
        const dmg = computeDamage(this._root, target, ability);
        const canKnock = ability?.knock && dmg.type!==GM.MISS && dmg.type!==GM.EVA;
        const lethal = target.total.states[GM.HP]+dmg.amount<=0;
        if(canKnock && lethal) {await this._knock(target, ability.knock);}   // 致命一擊先擊退再扣血，讓目標在被推到的位置死亡、換屍體
        target.takeDamage(dmg, this._root);
        if(dmg.detonated) {this._spreadDot(target, ability);}
        const knock = canKnock && !lethal ? this._knock(target, ability.knock) : null;
        if(ability?.fx) {await this._hitFx(ability, target, this._aim(target));}   // stage3: 命中特效，需明確設定 fx 才會顯示
        await knock;
        return dmg;
    }

    // 火浪(core/nova.js)：聚氣後從腳下往外掃，掃到誰誰才扣血、竄起火柱(沒打中的不竄)；燒得到的格子同施法範圍格
    async _attack_Nova(targets, ability)
    {
        const {scene} = this, {map} = scene, {w=1, h=1, nova:cfg, mark} = ability;
        const nova = new Nova(scene, this.root, cfg), me = {x:nova.x, y:nova.y};
        await Promise.all([this._cast(ability), nova.charge(ability.cast?.wait)]);

        const at = (ox, oy)=>({x:me.x+ox*GM.TILE_W, y:me.y+oy*GM.TILE_H});
        const open = (ox, oy)=>{
            const p = at(ox, oy);
            return (!ox && !oy) || (!map.isBlocked(...map.worldToTile(p.x, p.y)) && (ability.checkBlock===false || map.los(me, p, {roles:ability.roles ?? false})));
        };
        const wave = nova.blast(w, h, open);
        if(ability.fx) {this._hitFx(ability, null, me);}
        if(mark) {this._scorch(nova, mark, w, h, at, open);}
        await Promise.all([wave, ...targets.map(async (t)=>{
            await nova.reach(this._aim(t));
            if(!t.scene || !t.isAlive) {return;}
            const tiles = (t.tiles?.() ?? [map.worldToTile(t.pos.x, t.pos.y)]).map(([gx, gy])=>({gx, gy, ...map.tileToWorld(gx, gy)}));
            const aim = this._aim(t);
            const dmg = await this._onDamage(t, {...ability, fx:undefined});
            if(!(dmg.amount<0)) {return;}
            nova.burn(tiles);
            playParticle(scene, DB.particle(cfg.particle), {x:aim.x, y:aim.y-8});
        })]);
    }

    // 火浪掃過的零散焦痕：中心密、邊緣疏，只留在空地
    _scorch(nova, mark, w, h, at, open)
    {
        const {map} = this.scene, [x0, y0] = [Math.floor(w/2), Math.floor(h/2)];
        for(let i=0; i<w*h; i++)
        {
            const ox = i%w-x0, oy = Math.floor(i/w)-y0, far = Math.max(Math.abs(ox)/(x0 || 1), Math.abs(oy)/(y0 || 1));
            const p = at(ox, oy);
            if(Math.random()>0.7-far*0.5 || !open(ox, oy) || !map.isBareGround(...map.worldToTile(p.x, p.y))) {continue;}
            const size = GM.TILE_W*(mark.scale ?? 1)*Phaser.Math.FloatBetween(0.8, 1.2);
            const j = ()=>Phaser.Math.Between(-5, 5);
            nova.reach(p).then(()=>new GroundMark(this.scene, p.x+j(), p.y+j(), {...mark, fadeIn:250, turn:true}, size));
        }
    }

    _spreadDot(target, ability)
    {
        const {root} = this.ctx, map = this.scene.map;
        const {w=1, h=1} = ability.detonate;
        const [cx,cy] = map.worldToTile(target.pos.x, target.pos.y);
        const left = cx-Math.floor(w/2), top = cy-Math.floor(h/2);
        for(const role of this.scene.roles)
        {
            if(role===target || !role.isAlive) {continue;}
            const tiles = role.tiles?.() ?? [map.worldToTile(role.pos.x, role.pos.y)];
            if(!tiles.some(([x,y])=>x>=left && x<left+w && y>=top && y<top+h)) {continue;}
            role.emit(GM.EVT.UNDERATK, root.id);
            role.addEffs?.(ability.effects ?? [], 'target', 'hit', {by:root});
        }
    }

    _isMoveBlocked()
    {
        return this.root.actives?.some(eff=>eff.moveEvery>0 && eff.remaining>0 && (eff.remaining-1)%eff.moveEvery===0);
    }

    async _moveToward(target, {maxSteps=1}={})
    {
        const {bb,root} = this.ctx;

        if(this._isMoveBlocked()) {return false;}

        // root.findPath?.(target.pos); // 搜尋路徑，結果會存於 bb.path
        root.findPath?.({ent:target}); // 搜尋路徑，結果會存於 bb.path

        if(bb.path?.state>GM.PATH_NONE)
        {
            for(let i=0;i<maxSteps;i++)
            {
                if(bb.path.pts.length>1)
                {
                    await this._moveTo(bb.path.pts[0])
                    bb.path.pts.shift(); //bb.path.pts.splice(0,1);  
                }
                else {break;}
            }

            if(bb.path.pts.length===0) {delete bb.path;}
        }
        return false;
    }

    async _move()
    {
        const {bb,root,gw} = this.ctx;

        // stop() 只是設旗標，這裡要在「開始移動這一步之前」就攔下來，
        // 不然旗標設定的當下如果已經跑完上一步，還是會多走一步才停（下面 159 行那個檢查點太晚）
        if(bb.path.stop)
        {
            root.clearPath?.();
            bb.cACT.st='stopped';
            if(root.isPlayer) {root.updatePath?.();}
            else if(DEBUG.enable&&DEBUG.path) {root.updateDebugPath?.();}
            return;
        }

        bb.cACT.st='moving';
        if(bb.path.pts.length && this._isMoveBlocked()) {return;}
        if(bb.path.walk) {root.leaveHelm?.();}      // 離開舵，用走的

        if(bb.path.pts.length===0)
        {
            bb.cACT.st = 'reach';
            root.clearPath?.();
        }
        else
        {
            const pt = bb.path.pts[0];

            // 判斷前面是否有障礙物（整個身體，gw 先拿掉自己佔的格子，避免自擋）
            const w = gw(pt);
            
            if(w > GM.W.BLOCK) // 前面有障礙物
            // if(false) // 先不處理障礙物，直接嘗試移動，移動失敗再處理
            {
                // 判斷是否是目的地，如果不是，回傳值設成 'blocked'
                bb.cACT.st = bb.path.pts.length>1 ? 'blocked' : 'reach';
                this._pt = pt;
                if( bb.cACT.st==='reach') {root.clearPath?.();} 
            }
            else
            {
                await this._moveTo(pt);
                
                this._pre=this._cur;
                this._cur={w:w,pt:pt};

                if(bb.path.stop)
                {
                    root.clearPath?.();
                    bb.cACT.st='stopped';   // 玩家中途取消，不是真的抵達，不能跟 'reach' 混在一起
                }
                else
                {
                    bb.path.pts.shift();    // bb.path.pts.splice(0,1);
                    if(bb.path.pts.length===0) 
                    {
                        root.clearPath?.();
                        bb.cACT.st='reach';
                    }
                }
            }
        }

        if(root.isPlayer) {root.updatePath?.();}
        else if(DEBUG.enable&&DEBUG.path) {root.updateDebugPath?.();}
    }

    async _attack(targets, ability)
    {
        const {root} = this.ctx;

        if(!ability)   // 純武器普攻(沒使用技能)，targets 一定只有一個，依武器類型決定動畫
        {
            const target = targets[0];
            const onHit = ()=>this._onDamage(target, ability);
            if(root.total.type==='ranged') {await this._attack_Ranged(target, onHit, weaponAnim(root.total));}
            else {await this._attack_Melee(target, onHit, weaponAnim(root.total));}
            return true;
        }

        if(ability.nova) {await this._attack_Nova(targets, ability); return true;}

        await (this._casting = this._cast(ability));   // stage1: 施法動作，只播一次

        const travel = this._travel(ability);
        const doOne = async (target)=>
        {
            if(travel?.randomDelay) {await Utility.delay(Math.random()*travel.randomDelay);}   // 隨機延遲起始時間，避免整批同時/固定順序落下
            const onHit = ()=>this._onDamage(target, ability);
            if(!travel)                     {return onHit();}                            // 無 stage2，直接命中
            if(travel.type==='spell' || travel.type==='fall') {return this._fly(target, onHit, ability);}
            if(travel.type==='ranged')      {return this._attack_Ranged(target, onHit, ability.anim ?? root.total.anim, DB.particle(travel.particle));}
            if(travel.type==='melee')       {return this._attack_Melee(target, onHit, ability.anim ?? root.total.anim);}
        };

        if(targets.length>1 && travel?.parallel===false)   // 多目標且明確設定依序執行
        {
            for(const t of targets) {await doOne(t);}
        }
        else   // 預設：多目標同時執行(單一目標也走這裡，Promise.all 一個 promise 沒差)
        {
            await Promise.all(targets.map(doOne));
        }

        return true;
    }

    async _attackDecor(tiles, ability)   // minCount 補位用：純視覺，對空格播放 travel 動畫+命中特效，不造成傷害
    {
        const travel = this._travel(ability);
        if(!travel) {return;}
        await this._casting;      // 跟 _attack 同時呼叫，施法動作在那邊播

        const doOne = async (tile)=>
        {
            if(travel.randomDelay) {await Utility.delay(Math.random()*travel.randomDelay);}
            if(travel.type==='fall' && ability.meteor) {return this._fly(tile, ()=>ability.fx && this._hitFx(ability, null, tile.pos), ability);}   // 炸開那一刻就噴
            if(travel.type==='spell' || travel.type==='fall') {await this._fly(tile, null, ability);}
            if(ability.fx) {await this._hitFx(ability, null, tile.pos);}
        };

        if(tiles.length>1 && travel.parallel===false)   // 多個空格且明確設定依序執行
        {
            for(const t of tiles) {await doOne(t);}
        }
        else
        {
            await Promise.all(tiles.map(doOne));
        }
    }

    // 在指定世界座標(而非角色身上)播放一次性 icon 特效，給沒有角色的空格用
    _fxAt(pos, icon)
    {
        const sp = new Pic(this.scene, 30, 30, {icon, x:pos.x, y:pos.y});
        sp.setDepth(100);
        return new Promise((resolve)=>{
            this.scene.tweens.add({
                targets: sp,
                scale: {from:1, to:2},
                duration: 500,
                ease: 'linear',
                onComplete: ()=>{sp.destroy();resolve();}
            });
        });
    }

    _checkBlock()
    {
        const{bb,probe}=this.ctx;
        const obs = probe(this._pt);      // 取得障礙物
        if(obs?.hasCap?.('door'))        // 障礙物為門
        {
            return obs.aEmit(GM.OPEN_DOOR);
        }
        else
        {
            bb.path = null;
            bb.sta=GM.ST.IDLE;
        }
    }

    _closeDoorIfNeed()
    {
        const{probe}=this.ctx;
        const pre=this._pre;
        const cur=this._cur;
        if(pre?.w===GM.W.DOOR&&cur?.w!==GM.W.DOOR)
        {
            const go = probe(pre.pt);
            go.emit(GM.CLOSE_DOOR)
        }
    }

    async _flee(pos)
    {
        const{root,bb,fpt}=this.ctx;
        bb.path = null;
        const np = fpt(pos);
        if(np) {await this._moveTo(np);}
        else {root.speak?.('_beg_mercy'.lab());}
        if(DEBUG.enable&&DEBUG.path) {root.updateDebugPath?.();}
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 0. 初始化
        this.ctx.bb.cACT={}; 

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.move = this._move.bind(this);
        root.stepTo = this._moveTo.bind(this);
        root.moveToward = this._moveToward.bind(this);
        root.attack = this._attack.bind(this);
        root.attackDecor = this._attackDecor.bind(this);
        root.dashAttack = this._dashAttack.bind(this);
        root.sweepAttack = this._sweepAttack.bind(this);
        root.heavyAttack = this._heavyAttack.bind(this);
        root.castFx = this._castFx.bind(this);
        root.anim_melee = (target, onHit) => this._attack_Melee(target, onHit, root.total?.anim);
        root.checkBlock = this._checkBlock.bind(this);
        root.closeDoorIfNeed = this._closeDoorIfNeed.bind(this);
        root.flee = this._flee.bind(this);
        
        // 3.註冊(event)給其他元件或外部呼叫
    }

    
}
