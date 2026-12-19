import Behavior from './behavior.js'
import {GM} from '../../core/setting.js'

const FAR = 9;      // 離玩家超過幾格就算躲好(感知是 8 格)
const COWARD = ['skittish', 'passive_coward'];      // 本來就會逃的不用

// --- 具體行為：隔著水或牆挨打、自己又打不到 → 退到玩家看不見的地方；之後看到玩家走得到了再照常追 ---

export class BehRetreat extends Behavior
{
    constructor(opts={}) {super('RETREAT', {minInterval:opts.minInterval ?? 1, ...opts});}

    score(ctx)
    {
        const {bb, root} = ctx;
        const hurt = bb.hurtByPlayer;
        bb.hurtByPlayer = false;
        if(!hurt && !bb.retreat) {return [0, 'not hurt'];}
        if(COWARD.includes(bb.meta?.style)) {return [0, 'flees anyway'];}

        const p = GM.player;
        const was = bb.retreat;
        bb.retreat = p.isAlive && !this._hidden(ctx, root) && !root.canReach?.(p) && !root.shootPos?.(p);
        if(!bb.retreat)
        {
            if(was) {bb.lastKnownPos = null; root.clearPath?.();}
            return [0, was ? 'safe' : 'can fight back'];
        }
        return [this.weight, 'out of reach'];
    }

    _hidden({scene}, pt)
    {
        const p = GM.player.pos;
        return Math.max(Math.abs(pt.x - p.x)/GM.TILE_W, Math.abs(pt.y - p.y)/GM.TILE_H) > FAR || !scene.map.los(pt, p, {roles:false});
    }

    async act(ctx)
    {
        const {bb, root, scene} = ctx;
        bb.idleCnt = 5;
        if(bb.sta===GM.ST.SLEEP) {root.wake?.();}
        const ep = scene.map.nearest(root, bb.tile, pt=>this._hidden(ctx, pt));
        if(ep)
        {
            root.findPath?.({ep});
            if(bb.path?.state > GM.PATH.NONE)
            {
                await root.move?.();
                if(bb.cACT.st==='blocked') {await this._onBlocked(ctx);}
                return {ok:true, note:'retreat'};
            }
        }
        root.clearPath?.();
        await root.flee?.(GM.player.pos);       // 沒地方躲：能離多遠算多遠
        return {ok:true, note:'cornered'};
    }
}
