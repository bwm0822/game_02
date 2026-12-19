import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'boat';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : boat
// 功能 : 水上的船(usage boat，docs/boat.md)：玩家可以坐上去(com_sail.js)
//  坐上去的人裝進船的 container，夾在 depth>0 的前片正下方，座標變成相對船；船動人就跟著動，佔格只算船的
//  佔的格子記在水面上(root.onWater)；錨點＝格子底邊中間，放歪了自動對齊
//  沒有道具 id 的(Tiled 擺的公用船)不能收進包包
//--------------------------------------------------
export class COM_Boat extends Com
{
    get tag() {return _tag;}

    // 人已經站在船的位置上(呼叫端先走過去、拿掉自己的佔格)
    _board(who)
    {
        const {root} = this.ctx, p = who.pos, b = root.pos;
        root.toRuntime();
        root.putUnder(who, root.partsWhere(q=>q.depth > 0)[0]);
        who.pos = {x:p.x - b.x, y:p.y - b.y};
        who.carrier = root;
        root.rider = who;
        root.setZone(false, _tag);
    }

    // 人回到地圖上，位置不變
    _unboard()
    {
        const {root} = this.ctx, who = root.rider, p = who.pos;
        root.unputUnder(who);
        who.pos = p;
        who.carrier = null;
        root.rider = null;
        root.setZone(true, _tag);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root.onWater = true;    // 要在 ItemView 登記佔格之前(caps.js 的 pre)
        root.rider = null;
        root.board = this._board.bind(this);
        root.unboard = this._unboard.bind(this);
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
