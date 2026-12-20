import Com from './com.js'
import Inn from '../systems/inn.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import {T,dlog} from '../core/debug.js'
const _tag = 'bed';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : bed
// 功能 : 提供休息的功能；玩家＝開睡覺面板(systems/sleep.js)，NPC＝直接躺下
//  Tiled 的 rent＝要先訂房才能睡(systems/inn.js)
//--------------------------------------------------
export class COM_Bed extends Com
{
    constructor()
    {
        super();
        this._user=null;
    }

    get tag() {return _tag;}   // 回傳元件的標籤
    get scene() {return this._root.scene;}
    get pos() {return this._root.pos;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _rest(user) 
    {
        const{root,send}=this.ctx;
        if(user.sailing) {return;}
        if(user.isPlayer) {send('bed', root);}
        else {this._lie(user);}
    }

    _lie(user)
    {
        const{root}=this.ctx;
        user.sleepAt?.(root);
        root.putUnder(user, this._blanket);
        root.setZone(false, this.tag);
        this._user=user;
    }

    _setEmpty()
    {
        const{root}=this.ctx;
        root.unputUnder(this._user);
        root.setZone(true, this.tag);
        this._user=null;
    }

    // 被子＝prefab 標 blanket:true 的 png 零件：睡的人插在它正下方(比它後面的零件蓋得到人)；沒有＝人疊在所有零件上面
    _addBlanket()
    {
        const {root}=this.ctx;
        const hs = root.partsWhere?.(p=>p.blanket) ?? [];
        if(hs.length>1) {dlog(T.WARN)(`prefab ${this.ctx.bb.prefab} 有 ${hs.length} 片被子(blanket)，只認第一片`);}
        this._blanket = hs[0] ?? null;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        const pf = DB.prefab(this.ctx.bb.prefab) ?? {};
        this._addBlanket();

        const loc={x:pf.sleepX|0,y:pf.sleepY|0}
        
        // 1.提供 [外部操作的指令]
        root._setAct(GM.REST, ()=>Inn.canUse(this.ctx.bb.rent) ? GM.EN : GM.DIS);

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        // this.addP(root,'loc',{get:()=>loc});
        this.addRt('loc',{get:()=>loc})
        root.lie = this._lie.bind(this);
        root.setEmpty = this._setEmpty.bind(this);
 
        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.REST, this._rest.bind(this));
    }
}