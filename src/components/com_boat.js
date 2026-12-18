import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'boat';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : boat
// 功能 : 停在水上的船(usage boat，docs/boat.md)：玩家可以坐上去(com_sail.js)，坐上去之後這個物件就不見、下船時在原地再建一艘
//  佔的格子記在水面上(root.onWater)；錨點＝格子底邊中間，放歪了自動對齊
//  沒有道具 id 的(Tiled 擺的公用船)不能收進包包
//--------------------------------------------------
export class COM_Boat extends Com
{
    get tag() {return _tag;}

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root.onWater = true;    // 要在 ItemView 登記佔格之前(caps.js 的 pre)
        root._setAct(GM.SAIL, ()=>GM.player?.sailing ? GM.HIDE : GM.EN);
        root.canPickup = ()=>this.ctx.bb.id!=null && !GM.player?.sailing;
        root.on(GM.SAIL, (taker)=>taker.sail?.(root));
    }

    load()
    {
        const {root, scene} = this.ctx, {map} = scene, half = map.map.tileHeight/2;
        const c = map.tileToWorld(...map.worldToTile(root.x, root.y - half));
        root.updatePos({x:c.x, y:c.y + half});
    }
}
