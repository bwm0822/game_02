import Behavior from './behavior.js'
import {GM} from '../../core/setting.js'

const REGEN = 0.05;     // 每回合回復最大生命的幾成

// --- 具體行為：跟丟玩家的敵人走回原本的位置(bb.home)，邊走邊回血；有作息的人由 SCHEDULE 帶回去 ---

export class BehReturn extends Behavior
{
    constructor(opts={}) {super('RETURN', {minInterval:opts.minInterval ?? 1, ...opts});}

    _away({bb, root, scene})
    {
        if(!bb.home) {return false;}
        const [ax, ay] = scene.map.worldToTile(root.x, root.y), [bx, by] = scene.map.worldToTile(bb.home.x, bb.home.y);
        return ax !== bx || ay !== by;
    }

    _hurt({root}) {return root.total.states.hp < root.total.hpMax;}

    score(ctx)
    {
        const {bb, root} = ctx;
        if(bb.meta?.schedule || bb.sensePlayer || !root.isHostile?.()) {return [0, 'not returning'];}
        if(!this._away(ctx) && !this._hurt(ctx)) {return [0, 'at home'];}
        return [this.weight, 'go home'];
    }

    async act(ctx)
    {
        const {bb, root} = ctx;
        bb.sta = GM.ST.IDLE;
        if(this._hurt(ctx)) {root.heal?.(Math.max(1, Math.round(root.total.hpMax*REGEN)));}
        if(this._away(ctx))
        {
            root.findPath?.({ep:bb.home});
            if(bb.path?.state > GM.PATH.NONE)
            {
                await root.move?.();
                if(bb.cACT.st==='blocked') {await this._onBlocked(ctx);}
            }
            else {root.clearPath?.();}
        }
        return {ok:true, note:'return'};
    }
}
