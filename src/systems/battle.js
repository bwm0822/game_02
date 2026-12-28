import {GM, GS} from '../core/setting.js'

//--------------------------------------------------
// 戰鬥開始與結束(docs/combat-architecture.md §7)：有人出手＝start()；每回合 tick()，連續 CALM 回合沒有敵人盯著玩家＝回一般模式
//--------------------------------------------------
const CALM = 3;
const NEAR = 8;     // 被控制的敵人不會更新感知，這個範圍(格)內一律當成還盯著

const inTiles = (role, target, tiles)=>{
    const a = role.senseBB(tiles), b = target.gridBB;
    return Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
}

export default class Battle
{
    static _calm = 0;
    static _acted = false;      // 這回合有人出手，不算平靜

    static get on() {return GS.mode === GM.MODE.COMBAT;}

    static start()
    {
        GS.mode = GM.MODE.COMBAT;
        this._calm = 0;
        this._acted = true;
    }

    // 盯著玩家的敵人：感知到的、被同伴叫來正趕過去的、蓄力中的、被控制的
    static watchers(scene)
    {
        const p = GM.player;
        return scene.roles.filter(r=>r !== p && r.isAlive && r.isHostile?.()
                                    && (r.bb.sensePlayer || r.bb.alarmPos || r.bb.windup || (r.total?.states.ctrl && inTiles(r, p, NEAR))));
    }

    // 有敵人盯著而且貼在旁邊(含斜角)：不能換地圖
    static cornered(scene) {return this.watchers(scene).some(r=>inTiles(r, GM.player, 1));}

    static tick(scene)
    {
        const acted = this._acted;
        this._acted = false;
        if(!this.on || acted || !GM.player.isAlive || this.watchers(scene).length) {this._calm = 0; return;}
        if(++this._calm < CALM) {return;}
        this._calm = 0;
        GS.mode = GM.MODE.NORMAL;
        scene.events.emit('msg', '_combat_end'.lab());
    }
}
