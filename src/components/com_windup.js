import Com from './com.js'
import DB from '../data/db.js'
import Battle from '../systems/battle.js'
import {GM} from '../core/setting.js'
import {heavyPlan, heavyVictims, rushTo, leapTo, tilesOf} from '../core/heavy.js'

const RED = 0xff2020;
const READ = 250;       // 紅格畫出來後停一下再換下一個人
const FX = 'windup';    // fx.json：蓄力中的樣子

const _tag = 'windup';
//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : windup
// 功能 : 敵人的重招(ability.json 有 windup：蓄力幾回合)
//  第一回合擺姿勢、畫紅格、進冷卻，範圍鎖定在格子上(core/heavy.js)；蓄滿那回合打範圍裡所有人(含其他敵人)
//  昏迷、結凍(com_stats)、真的被推動(com_action)會打斷；死掉紅格立刻消失。不存檔
//--------------------------------------------------
export class COM_Windup extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤
    get scene() {return this._root.scene;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    async _start(target, id)
    {
        const {root,bb} = this.ctx, ab = DB.ability(id);
        const plan = heavyPlan(this.scene.map, root, target, ab);
        if(!plan) {return false;}
        bb.abilities[id] = {skip:true, remain:ab.cd};       // 被打斷也算用過
        bb.windup = {id, left:ab.windup, ...plan};
        Battle.start();

        root.clearPath?.();
        root.face?.(plan.aim);
        this._pose(ab, plan.aim);
        root.fxOn?.(FX);
        this._draw();

        // 玩家正在走路或忙：停下來，才來得及躲
        const p = GM.player;
        if(heavyVictims(this.scene.map, root, plan.cells).includes(p)) {p.stop?.(); p.stopBusy?.('hurt');}
        await new Promise(resolve=>this.scene.time.delayedCall(READ, resolve));
        return true;
    }

    // 停在揮下去之前：有 ready 的動畫卡在 ready，hold 的(拉弓)播到底停住
    _pose(ab, aim)
    {
        const {root} = this.ctx;
        const id = ab.anim, hold = DB.anim(id)?.hold;
        const free = hold ? undefined : new Promise(resolve=>{this._release = resolve;});
        this._swing = root.anim_play?.(id, aim, hold ? {} : {ready:()=>free});
    }

    // 最後一回合填滿，還要再等的比較淡
    _draw()
    {
        const {bb} = this.ctx, map = this.scene.map, last = bb.windup.left<=1;
        const g = this._gfx ??= this.scene.add.graphics().setDepth(1);
        g.clear();
        g.fillStyle(RED, last ? 0.45 : 0.18).lineStyle(2, RED, 0.9);
        for(const c of bb.windup.cells)
        {
            const p = map.tileToWorld(...c), [w, h] = [GM.TILE_W, GM.TILE_H];
            g.fillRect(p.x-w/2+1, p.y-h/2+1, w-2, h-2).strokeRect(p.x-w/2+2, p.y-h/2+2, w-4, h-4);
        }
        this._blink?.remove();
        g.setAlpha(1);
        this._blink = this.scene.tweens.add({targets:g, alpha:0.55, duration:350, yoyo:true, repeat:-1, ease:'Sine.InOut'});
    }

    // 蓄力中輪到自己：還沒滿就繼續蓄，滿了打出去
    async _step()
    {
        const {root,bb} = this.ctx, w = bb.windup;
        if(!w) {return false;}
        if(--w.left>0) {root.face?.(w.aim); this._draw(); return true;}

        const map = this.scene.map, ab = DB.ability(w.id);
        let victims = heavyVictims(map, root, w.cells), landing = null;
        if(ab.rush)
        {
            root.removeWeight?.();
            landing = rushTo(map, root, w.cells);
            root.addWeight?.();
        }
        else if(ab.scope===GM.LEAP)
        {
            landing = leapTo(map, root, w.cells[0], ab.range);
            const [tx,ty] = w.cells[0];
            if(!landing && !tilesOf(root).some(([x,y])=>Math.max(Math.abs(x-tx), Math.abs(y-ty))<=1)) {victims = [];}
        }

        const pose = this._swing, release = this._release;
        root.fxOff?.(FX);
        this._erase();
        bb.windup = null;
        this._release = null;
        await root.heavyAttack?.(victims, ab, {aim:w.aim, landing, swing:()=>{release?.(); return pose;}});
        return true;
    }

    _erase()
    {
        this._blink?.remove();
        this._blink = null;
        this._gfx?.destroy();
        this._gfx = null;
    }

    _clear()
    {
        const {root,bb} = this.ctx;
        if(!bb.windup) {return false;}
        bb.windup = null;
        root.fxOff?.(FX);
        this._erase();
        root.anim_cancel?.();
        this._release?.();
        this._release = null;
        return true;
    }

    _break() {if(this._clear()) {this.ctx.root.popup?.('_windup_break'.lab(), '#ff0', '#000');}}

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        this.ctx.bb.windup = null;

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.windup = this._start.bind(this);
        root.stepWindup = this._step.bind(this);
        root.breakWindup = this._break.bind(this);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.ONDEAD, this._clear.bind(this));
    }

    unbind() {this._erase();}
}
