import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import {hullOf} from '../data/waterdata.js'
const _tag = 'sail';
const USAGE = 'boat';
const SEEK = 5;         // 讀檔時原本那格不能停(地圖改過、被佔了)：往外找幾格

//--------------------------------------------------
// 類別 : 元件(component)，只有玩家
// 標籤 : sail
// 功能 : 坐船(docs/boat.md)：root.sail(船物件) 上船(人裝進船的 container，com_boat 的 root.board)
//  掌舵＝root.sailing：體型 bb.tile 換成船的(root.hull，尋路、站位都看水面)，走路(com_action 的 _moveTo)動的是船
//  小船：一上船就掌舵；往陸地走一步＝自動下船(_moveTo 呼叫 root.disembark)，船留在原來那格水上
//  大船(prefab 有 deck)：先在甲板上走(root.deckStep)，走到舵那格＝掌舵(root.arrive)；掌舵時要走路＝先離開舵(root.leaveHelm、root.walkTile)
//  船頭：只有自己划動(_moveTo)才轉(root.steer)，用 prefab 的 look r／l／u／d，斜的看左右
//  存檔 {sail:{prefab, id?, look?}}：掌著舵的船跟著人存(跨地圖要帶走)，讀檔時建回來；id＝收得回包包的船的道具
//   站在甲板上的：船自己存，讀檔時腳下有甲板就站上去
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

    // 站上船(位置不變)
    _aboard(boat)
    {
        this.ctx.root.removeWeight();
        boat.board(this.ctx.root);
    }

    _ashore()
    {
        const {root} = this.ctx;
        root.carrier.unboard(root);
        root.addWeight();
        root.updateDepth();
    }

    _takeHelm()
    {
        const {root, bb, scene} = this.ctx, boat = root.carrier;
        this._boat = boat;
        this._body = bb.tile;
        bb.tile = boat.hull;
        boat.takeHelm(root);
        this._changed();
        this._wakeAt = boat.posG;
        this._evt = scene.events;       // 關場景時角色先被 destroy、拿不到 scene 了
        this._evt.on('update', this._wake, this);
        this._evt.once('shutdown', this._calm, this);
    }

    _dropHelm()
    {
        this._calm();
        this._boat.leaveHelm();
        this._boat = null;
        this.ctx.bb.tile = this._body;
        this._changed();
    }

    _calm()
    {
        this._evt.off('update', this._wake, this);
        this._evt.off('shutdown', this._calm, this);
    }

    // 划動時每走一小段在船底留一圈漣漪
    _wake()
    {
        const {scene} = this.ctx, a = this._wakeAt, p = this._boat.posG, n = this._boat.hull.tw;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if(d < GM.RIPPLE.STEP*n) {return;}
        this._wakeAt = p;
        if(d < scene.map.map.tileWidth*2*n) {scene.waterSurf?.ripple(p.x, p.y, GM.RIPPLE.BOAT*n);}    // 太遠＝被傳送
    }

    _steer(pt)
    {
        if(!this.sailing) {return;}
        const [x0, y0] = this._cell(), [x1, y1] = this._cell(pt);
        const look = x1>x0 ? 'r' : x1<x0 ? 'l' : y1<y0 ? 'u' : y1>y0 ? 'd' : null;
        if(look) {this._boat.turn(look);}
    }

    // 掌舵、離開舵之後：水面的出口要跟著出現／收起(GameScene)
    _changed() {this.ctx.send('waterway');}

    async _sail(boat)
    {
        const {root, bb, scene, send} = this.ctx, {map} = scene;
        if(root.carrier || bb.sta===GM.ST.ACTION)       // 大船：走上甲板就在船上了
        {
            if(root.carrier===boat && boat.hasDeck && !this.sailing) {send('msg', '_ship_helm'.lab());}
            return false;
        }
        if(boat.hasDeck) {return false;}
        const c = map.tileToWorld(...this._cell(boat.posG));
        const sta = bb.sta;
        bb.sta = GM.ST.ACTION;
        await root.stepTo(c);
        bb.sta = sta;
        if(!boat.scene || !root.isAlive) {return false;}
        this._aboard(boat);
        this._takeHelm();
        root.next?.();
        return true;
    }

    // 走上／走下甲板的一步：上船先進船的 container、下船走完才出來(不然會被船身蓋住)；回傳走完要做的事，跟甲板無關＝undefined
    _deckStep(pt)
    {
        const {root, scene} = this.ctx, from = root.carrier;
        if(this.sailing) {return undefined;}
        const to = scene.map.deckAt(...this._cell(pt));
        if(to && to!==from)
        {
            if(from) {this._ashore();}
            this._aboard(to);
        }
        return from && !to ? ()=>this._ashore() : undefined;
    }

    // 走到了(沒有要互動的對象)：停在舵那格＝掌舵
    _arrive()
    {
        const {root, send} = this.ctx, ship = root.carrier;
        if(!ship || this.sailing || ship.deckIndex(...this._cell())!==0) {return;}
        this._takeHelm();
        send('msg', '_ship_steer'.lab());
    }

    // 大船離開舵，站在原地；小船沒有這件事
    _leaveHelm() {if(this._boat?.hasDeck) {this._dropHelm();}}

    // 船留在現在的位置；人的位置不變(接著由呼叫端走上岸或換地圖)
    _disembark()
    {
        const {root, scene} = this.ctx, {map} = scene, boat = root.carrier;
        if(!boat) {return;}
        if(this.sailing) {this._dropHelm();}
        this._ashore();
        const docked = (p)=>(boat.hasDeck ? boat.deckCells(this._cell(p)) : [this._cell(p)]).some(c=>map.hasSide(...c, {around:true}));
        const c = map.getPt(boat.posG);
        if(!docked(c))     // 不在岸邊(被傳送走)：船漂到最近的岸邊，不然再也拿不到
        {
            boat.removeWeight();
            const p = map.nearest(c, boat.hull, q=>map.isWater(...this._cell(q)) && docked(q));
            boat.addWeight();
            if(p) {boat.updatePos({x:boat.pos.x + p.x - c.x, y:boat.pos.y + p.y - c.y});}
        }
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
        const {bb} = this.ctx;
        this._boat = null;
        bb.tile = {...bb.tile, deck:true};      // 走得上大船的甲板(map._graphOf)

        const big = ()=>!!this._boat?.hasDeck;
        root._setAct(GM.UNSAIL, ()=>!this.sailing || big() ? GM.HIDE : this._shores().length ? GM.EN : GM.DIS);
        root._setAct(GM.HELM, ()=>root.carrier && !this.sailing ? GM.EN : GM.HIDE);
        root._setAct(GM.UNHELM, ()=>big() ? GM.EN : GM.HIDE);
        this.addRt('sailing', {get:()=>this.sailing});
        this.addRt('walkTile', {get:()=>big() ? this._body : undefined});      // 掌大船的舵時，離開舵用走的體型
        root.sail = this._sail.bind(this);
        root.disembark = this._disembark.bind(this);
        root.leaveHelm = this._leaveHelm.bind(this);
        root.deckStep = this._deckStep.bind(this);
        root.arrive = this._arrive.bind(this);
        root.steer = this._steer.bind(this);
        root.on(GM.UNSAIL, ()=>{
            const pt = this.sailing && this._shores()[0];
            return pt ? root.cmd({pt}) : undefined;
        });
        root.on(GM.UNHELM, ()=>this._leaveHelm());
        root.on(GM.HELM, ()=>{
            const [helm] = root.carrier?.deckCells() ?? [];
            if(!helm) {return undefined;}
            if(root.carrier.deckIndex(...this._cell())===0) {return this._arrive();}
            return root.cmd({pt:this.ctx.scene.map.tileToWorld(...helm)});
        });
    }

    load(data)
    {
        const info = data?.[_tag];
        if(this.sailing) {return;}
        const {root, scene} = this.ctx, {map} = scene;
        if(!info)
        {
            const ship = map.deckAt(...this._cell());
            if(ship) {this._aboard(ship); root.updateDepth();}
            return;
        }
        const own = info.id!=null && !!DB.item(info.id), pf = DB.prefab(info.prefab);
        const at = pf && map.waterSpot(this._cell(), hullOf(pf), SEEK);
        if(!at)     // 沒地方停：自己的船回包包
        {
            if(own) {root.receive?.({id:info.id, count:1});}
            return;
        }
        const c = map.tileToWorld(...at), g = pf.grid;
        root.updatePos(c);
        this._aboard(map.addRuntime(USAGE, c.x - g.x - g.w/2, c.y - g.y - g.h/2, {...(own ? {id:info.id, count:1} : {prefab:info.prefab}), look:info.look}));
        this._takeHelm();
    }

    save()
    {
        const b = this._boat;
        if(!b) {return {};}
        const look = b.getLook();
        return {[_tag]:{prefab:b.bb.prefab, ...(b.bb.id!=null && {id:b.bb.id}), ...(look && {look})}};
    }
}
