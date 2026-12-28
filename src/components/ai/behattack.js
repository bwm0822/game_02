import Behavior from './behavior.js'
import {GM} from '../../core/setting.js'
import {T,dlog} from '../../core/debug.js'
import {before, chase} from './tactic.js'

// --- 具體行為：攻擊（近戰/遠程） ---

export class BehAttack extends Behavior 
{
    constructor(opts={}) 
    { 
        super('ATTACK', { minInterval: opts.minInterval ?? 1, ...opts }); 
        this._onAttack=false;
        this._t=null;
    }

    score(ctx)
    {
        // 回傳 [score, reason]；0 代表不考慮
        const {bb,root,fav} = ctx;

        if(!bb.sensePlayer)         // 沒有目標
        {
            if(this._onAttack)
            {
                this._onAttack = false;
                bb.go = null;           // 清除目前目標點
                root.clearPath?.();     // 清除路徑
            }
            return [0, 'no target'];
        }

        const style = bb.meta?.style;
        if(style === 'aggressive')
        {
            this._t = bb.sensePlayer;
            return [this.weight, 'aggressive'];
        }

        if(fav() > GM.FAV.HATE) { return [0, 'not hated']; }
        this._t = bb.sensePlayer;
        return [this.weight, 'hated'];

    }

    async act(ctx) 
    {
        const {bb,root,scene} = ctx;
        bb.idleCnt = 5; // 重設進入IDLE狀態的回合數

        this._onAttack=true;
        const t=this._t;
        bb.lastKnownPos = {x: t.x, y: t.y};

        // check HP
        dlog(T.NPC,bb.id)(root.total);
        const hpMax = root.total.hpMax;
        const hp = root.total.states.hp;
        if(hp < hpMax*0.5) 
        {
            dlog(T.NPC,bb.id)('HP低於50%'); 
            const ab = root.queryAb?.('heal')?.[0];
            if(ab)
            {
                const ok = await root.useAb?.(root, ab);
                if(ok) { this._commitUse(ctx); return { ok:true, note:'heal' }; }
                else {return { ok:false, note:'heal failed' };}
            }
        }
        
        
        // 走位(role.json 的 tactic)：被貼近的先退一步
        if(await before(ctx, t)) {this._commitUse(ctx); return { ok:true, note:'back off' };}

        // 重招：這回合擺姿勢，之後由 BehWindup 接手
        for(const id of root.queryHeavy?.() ?? [])
        {
            if(await root.windup?.(t, id)) {this._commitUse(ctx); return { ok:true, note:'windup' };}
        }

        const ab = root.queryAb?.('atk')?.[0];
        if(ab)
        {
            const ok = await root.useAb?.(t, ab);
            if(ok) { this._commitUse(ctx); return { ok:true, note:'attack' }; }
            // else {return { ok:false, note:'attack failed' };}
        }

        // 有射程的不能隔著牆射
        const clear = ()=>root.total.range<=1 || scene.map.los(root.pos, t.aimAt(root.pos), {roles:false});
        if (root.inAttackRange?.(t) && clear()) 
        {
            const ok = await root.attack?.([t]);
            if (ok) { this._commitUse(ctx); return { ok:true, note:'attack' }; }
            else {return { ok:false, note:'attack failed' };}
        } 
        else
        {
            const go = chase(ctx, t);
            if(go?.wait) {root.clearPath?.(); root.face?.(t.pos); return { ok:true, note:'hold' };}
            if(go?.path) {root.setPath?.(go.path);}
            else {root.findPath?.({ent:t});}
            // 找不到路就原地盯著，下回合再判斷；路徑要清掉，不然 Schedule 會拿這個沒有 pts 的 path 去 move
            if(!(bb.path?.state>GM.PATH.NONE))
            {
                // 有射程的走到打得到的地方(隔著水、牆)，已經在那裡＝等冷卻
                const ep = root.shootPos?.(t);
                if(ep) {root.findPath?.({ep});}
                if(!ep || !bb.path?.pts?.length) {root.clearPath?.(); return { ok:true, note:'unreachable' };}
            }
            await root.move?.();
            if(bb.cACT.st==='blocked') {await this._onBlocked(ctx);}
            return { ok:true, note:'chase' };
        }
    }
}