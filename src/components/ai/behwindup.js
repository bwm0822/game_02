import Behavior from './behavior.js'

// --- 具體行為：重招蓄力中，蓄滿就打出去(com_windup.js)；開始蓄力在 BehAttack ---

export class BehWindup extends Behavior
{
    constructor(opts={}) {super('WINDUP', {minInterval:opts.minInterval ?? 1, ...opts});}

    score({bb}) {return bb.windup ? [this.weight, bb.windup.id] : [0, 'not winding up'];}

    async act({bb, root})
    {
        bb.idleCnt = 5;
        await root.stepWindup?.();
        return {ok:true, note:'windup'};
    }
}
