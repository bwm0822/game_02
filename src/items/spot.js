import {GM} from '../core/setting.js'

// 空地上的一格(不是 GameObject，不進 gos、不存檔)：右鍵空地的選單(開墾)當目標，
// 玩家 cmd 走到它旁邊後 aEmit(act) 轉給玩家自己做；開墾同種植格只站左右(caps.js 的 side)
export default class Spot
{
    constructor(scene, pt)
    {
        this.scene = scene;
        this._t = scene.map.worldToTile(pt.x, pt.y);
        this.pos = scene.map.tileToWorld(...this._t);
    }

    getPts(mover)
    {
        const [tx,ty] = this._t;
        return this.scene.map.getApproachEps({x0:tx, y0:ty, x1:tx, y1:ty}, mover?.bb.tile, {side:'lr'});
    }

    async aEmit(act, taker)
    {
        if(act===GM.TILL) {await taker.till?.(this.pos);}
    }
}
