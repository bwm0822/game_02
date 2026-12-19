import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
const _tag = 'sail';
const USAGE = 'boat';
const BODY = {tw:1, th:1, ax:0, ay:0, water:true};      // 坐在船上的體型：尋路、站位、衝刺、靠近目標都改看水面(map._graphOf)
const WAKE_Y = 0;       // 漣漪的中心：船底
const LIFT = 8;         // 坐船時人抬高(只有畫面)：船底離格子下緣 4px，不抬的話腳會從船底露出來
const SEEK = 5;         // 讀檔時原本那格不能停(地圖改過、被佔了)：往外找幾格

//--------------------------------------------------
// 類別 : 元件(component)，只有玩家
// 標籤 : sail
// 功能 : 坐船(docs/boat.md)：root.sail(船物件) 坐上去(人裝進船的 container，com_boat 的 root.board)，
//  走路(com_action 的 _moveTo)動的是船；划到岸邊往陸地走一步＝自動下船(_moveTo 呼叫 root.disembark)，船留在原來那格水上
//  船頭：只有自己划動(_moveTo)才轉(root.steer)，用 prefab 的 look r／l／u／d，斜的看左右；prefab 沒有那個 look＝不轉
//  存檔 {sail:{prefab, id?, look?}}：坐著的船跟著人存(跨地圖要帶走)，讀檔時在腳下建回來；id＝收得回包包的船的道具
//--------------------------------------------------
export class COM_Sail extends Com
{
    get tag() {return _tag;}
    get sailing() {return !!this._boat;}

    _cell(p=this.ctx.root.pos)
    {
        const {map} = this.ctx.scene;
        return map.worldToTile(p.x, p.y);
    }

    _ride(boat)
    {
        const {root, bb, scene} = this.ctx;
        root.removeWeight();
        this._boat = boat;
        this._body = bb.tile;
        bb.tile = BODY;
        boat.board(root);
        root.view.y = -LIFT;
        this._changed();
        this._wakeAt = boat.pos;
        this._evt = scene.events;       // 關場景時角色先被 destroy、拿不到 scene 了
        this._evt.on('update', this._wake, this);
        this._evt.once('shutdown', this._calm, this);
    }

    _calm()
    {
        this._evt.off('update', this._wake, this);
        this._evt.off('shutdown', this._calm, this);
    }

    // 划動時每走一小段在船底留一圈漣漪
    _wake()
    {
        const {root, scene} = this.ctx, a = this._wakeAt, p = root.pos;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if(d < GM.RIPPLE.STEP) {return;}
        this._wakeAt = p;
        if(d < scene.map.map.tileWidth*2) {scene.waterSurf?.ripple(p.x, p.y + WAKE_Y, GM.RIPPLE.BOAT);}    // 太遠＝被傳送
    }

    _steer(pt)
    {
        if(!this.sailing) {return;}
        const [x0, y0] = this._cell(), [x1, y1] = this._cell(pt);
        const look = x1>x0 ? 'r' : x1<x0 ? 'l' : y1<y0 ? 'u' : y1>y0 ? 'd' : null;
        if(look && this._boat.partsWhere(p=>p.look===look).length) {this._boat.setLook(look);}
    }

    // 船上下之後：水面的出口要跟著出現／收起(GameScene)
    _changed() {this.ctx.send('waterway');}

    async _sail(boat)
    {
        const {root, bb, scene} = this.ctx, {map} = scene;
        if(this.sailing || bb.sta===GM.ST.ACTION) {return false;}
        const c = map.tileToWorld(...this._cell({x:boat.x, y:boat.y - map.map.tileHeight/2}));
        const sta = bb.sta;
        bb.sta = GM.ST.ACTION;
        await root.stepTo(c);
        bb.sta = sta;
        if(!boat.scene || !root.isAlive) {return false;}
        this._ride(boat);
        root.next?.();
        return true;
    }

    // 船留在現在這格；人的位置不變(接著由呼叫端走上岸)
    _disembark()
    {
        if(!this.sailing) {return;}
        const {root, bb, scene} = this.ctx, {map} = scene, boat = this._boat;
        const [tx, ty] = this._cell();
        this._calm();
        boat.unboard();
        this._boat = null;
        root.view.y = 0;
        bb.tile = this._body;
        root.addWeight();
        root.updateDepth();
        if(!map.hasSide(tx, ty, {around:true}))     // 不在岸邊(被傳送走)：船漂到最近的岸邊，不然再也拿不到
        {
            const p = map.nearest(root, BODY, q=>map.isWater(...this._cell(q)) && map.hasSide(...this._cell(q), {around:true}));
            if(p) {boat.updatePos({x:p.x, y:p.y + map.map.tileHeight/2});}
        }
        this._changed();
    }

    // 上下左右可以上岸的格子
    _shores()
    {
        const {map} = this.ctx.scene, [tx, ty] = this._cell();
        return [[0, 1], [-1, 0], [1, 0], [0, -1]].map(([dx, dy])=>map.tileToWorld(tx+dx, ty+dy)).filter(p=>map.isStandable(p));
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        this._boat = null;

        root._setAct(GM.UNSAIL, ()=>!this.sailing ? GM.HIDE : this._shores().length ? GM.EN : GM.DIS);
        this.addRt('sailing', {get:()=>this.sailing});
        root.sail = this._sail.bind(this);
        root.disembark = this._disembark.bind(this);
        root.steer = this._steer.bind(this);
        root.on(GM.UNSAIL, ()=>{
            const pt = this.sailing && this._shores()[0];
            return pt ? root.cmd({pt}) : undefined;
        });
    }

    load(data)
    {
        const info = data?.[_tag];
        if(!info || this.sailing) {return;}
        const {root, scene} = this.ctx, {map} = scene;
        const own = info.id!=null && !!DB.item(info.id);
        const [tx, ty] = this._cell();
        const ok = ([x, y])=>map.isStandable(map.tileToWorld(x, y), BODY);
        let at = ok([tx, ty]) ? [tx, ty] : null;
        for(let r=1; r<=SEEK && !at; r++)
        {
            for(let y=ty-r; y<=ty+r && !at; y++)
                for(let x=tx-r; x<=tx+r && !at; x++) {if(Math.max(Math.abs(x-tx), Math.abs(y-ty))===r && ok([x, y])) {at = [x, y];}}
        }
        if(!DB.prefab(info.prefab) || !at)     // 沒地方停：自己的船回包包
        {
            if(own) {root.receive?.({id:info.id, count:1});}
            return;
        }
        const c = map.tileToWorld(...at);
        root.updatePos(c);
        this._ride(map.addRuntime(USAGE, c.x, c.y + map.map.tileHeight/2, {...(own ? {id:info.id, count:1} : {prefab:info.prefab}), look:info.look}));
    }

    save()
    {
        const b = this._boat;
        if(!b) {return {};}
        const look = b.getLook();
        return {[_tag]:{prefab:b.bb.prefab, ...(b.bb.id!=null && {id:b.bb.id}), ...(look && {look})}};
    }
}
