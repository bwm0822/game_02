import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import {hullOf} from '../data/waterdata.js'
const _tag = 'boat';
const LIFT = 8;         // 船上的人抬高幾 px(只有畫面)：船底離格子下緣 4px，不抬的話腳會從船底露出來；prefab 的 lift 優先
const FEET = 10;        // 比前後時人的腳在錨點下面幾 px

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : boat
// 功能 : 水上的船(usage boat，docs/boat.md)：玩家可以坐上去(com_sail.js)
//  船上的人裝進船的 container，夾在蓋得到他的前片正下方，座標變成相對船；船動人就跟著動，佔格只算船的
//  掌舵的人＝root.rider；大船(prefab 有 deck)另有站在甲板上的人，格子編號照 deck 的順序，第 0 個＝舵＝佔格正中央
//  佔的格子記在水面上(root.onWater)；錨點＝佔格底邊中間，放歪了自動對齊
//  沒有道具 id 的(Tiled 擺的公用船)不能收進包包
//--------------------------------------------------
export class COM_Boat extends Com
{
    get tag() {return _tag;}
    get _deck() {return this._pf?.deck;}

    _center() {const {root, scene} = this.ctx; return scene.map.worldToTile(root.posG.x, root.posG.y);}

    // 甲板的格子 [[tx,ty],…]，順序＝編號；center＝船在別的位置時的正中央那格
    _deckCells(center=this._center())
    {
        if(!this._deck) {return [];}
        const cells = this._deck[this.ctx.root.getLook()] ?? this._deck[this._pf.look] ?? [];
        return cells.map(([dx, dy])=>[center[0] + dx, center[1] + dy]);
    }

    _deckIndex(tx, ty) {return this._deckCells().findIndex(([x, y])=>x===tx && y===ty);}

    // 人已經站在船上的位置(呼叫端先拿掉自己的佔格)
    _board(who)
    {
        const {root} = this.ctx, p = who.pos, b = root.pos;
        if(!this._crew.length) {root.setZone(false, _tag);}     // 有人在船上：點到的是人、甲板、水面
        this._crew.push(who);
        root.putUnder(who, null);
        who.pos = {x:p.x - b.x, y:p.y - b.y};
        who.carrier = root;
        who.view.y = -root.lift;
        this._layer(who);
    }

    // 人回到地圖上，位置不變
    _unboard(who)
    {
        const {root} = this.ctx, p = who.pos;
        this._crew = this._crew.filter(w=>w!==who);
        root.unputUnder(who);
        who.pos = p;
        who.carrier = null;
        who.view.y = 0;
        if(!this._crew.length) {root.setZone(true, _tag);}
    }

    // 前片(零件 depth>0)蓋住站在它底邊後面的人：桅杆前後都能站，船舷底邊最低、永遠蓋著腳
    _layer(who)
    {
        const {root} = this.ctx;
        const low = (h)=>{const i = h.list[0]; return h.y + (1 - i.originY)*i.displayHeight;};
        root.putUnder(who, root.partsWhere(q=>q.depth > 0).find(h=>h.visible && low(h) > who.y + who.view.y + FEET));
    }

    // 掌舵：船從這時候開始會搬動(Tiled 擺的改成跟著現在的位置存)
    _takeHelm(who)
    {
        this.ctx.root.toRuntime();
        this.ctx.root.rider = who;
    }

    // 換船頭方向：甲板上的人站到同編號的格子；prefab 沒有那個 look＝不轉
    _turn(look)
    {
        const {root, scene} = this.ctx;
        if(look===root.getLook() || !root.partsWhere(p=>p.look===look).length) {return;}
        const at = this._crew.map(w=>this._deckIndex(...scene.map.worldToTile(w.pos.x, w.pos.y)));
        root.setLook(look);
        const cells = this._deckCells();
        this._crew.forEach((w, i)=>{
            const c = w!==root.rider && cells[at[i]], p = c && scene.map.tileToWorld(...c), b = root.pos;
            if(p) {w.pos = {x:p.x - b.x, y:p.y - b.y};}
            this._layer(w);
        });
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        const {bb, scene} = this.ctx;
        const pf = this._pf = DB.prefab(bb.prefab);
        this._crew = [];
        root.onWater = true;    // 要在 ItemView 登記佔格之前(caps.js 的 pre)
        root.rider = null;
        root.lift = pf?.lift ?? LIFT;
        root.hull = hullOf(pf);             // 掌舵的人的體型(bb.tile)
        root.hasDeck = !!this._deck;
        root.deckCells = this._deckCells.bind(this);
        root.deckIndex = this._deckIndex.bind(this);
        root.board = this._board.bind(this);
        root.unboard = this._unboard.bind(this);
        root.layer = this._layer.bind(this);
        root.takeHelm = this._takeHelm.bind(this);
        root.leaveHelm = ()=>{root.rider = null;};
        root.turn = this._turn.bind(this);
        if(root.hasDeck)
        {
            scene.map.ships.add(root);
            root.getPts = ()=>this._deckCells().map(c=>scene.map.tileToWorld(...c));     // 上大船＝走到甲板上
        }
        root._setAct(GM.SAIL, ()=>GM.player?.carrier ? GM.HIDE : GM.EN);
        root.canPickup = ()=>this.ctx.bb.id!=null && !GM.player?.carrier;
        root.on(GM.SAIL, (taker)=>taker.sail?.(root));
    }

    unbind(root)
    {
        this.ctx.scene.map.ships.delete(root);
        super.unbind?.(root);
    }

    load()
    {
        const {root, scene} = this.ctx, {map} = scene;
        const c = map.tileToWorld(...this._center()), g = root.posG, p = root.pos;
        root.updatePos({x:p.x + c.x - g.x, y:p.y + c.y - g.y});
    }
}
