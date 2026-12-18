import {GM} from '../core/setting.js'

// 空地上的一格(不是 GameObject，不進 gos、不存檔)：右鍵空地的選單(開墾、挖水池)當目標，
// 玩家 cmd 走到它旁邊後 aEmit(act) 轉給玩家自己做；只站左右(同種植格，caps.js 的 side)，左右站不了人＝上下也行(這時只會出挖水池)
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
        const map = this.scene.map;
        return map.getApproachEps({x0:tx, y0:ty, x1:tx, y1:ty}, mover?.bb.tile, {side:map.hasSide(tx,ty) ? 'lr' : null});
    }

    async aEmit(act, taker)
    {
        if(act===GM.TILL) {await taker.till?.(this.pos);}
        else if(act===GM.DIG) {taker.dig?.(this.pos);}     // 持續動作：等它＝回合卡住
    }
}
