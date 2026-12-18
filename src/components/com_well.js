import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'well';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : scoop
// 功能 : 可以舀水裝進水壺(池塘、挖的水池)
//--------------------------------------------------
export class COM_Scoop extends Com
{
    get tag() {return 'scoop';}

    bind(root)
    {
        super.bind(root);
        root._setAct(GM.FILL, ()=>root.walkOver ? GM.HIDE : GM.EN);     // 蓋了橋的水格不能裝
        root.on(GM.FILL, ()=>this.ctx.send('fill'));
    }
}

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : well
// 功能 : 提供水井的功能=>喝水、裝水
//--------------------------------------------------
export class COM_Well extends COM_Scoop
{

    get tag() {return _tag;}   // 回傳元件的標籤
    get scene() {return this._root.scene;}
    get pos() {return this._root.pos;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _drink(role) {role.drink?.();}

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        
        // 1.提供 [外部操作的指令]
        root._setAct(GM.DRINK, ()=>GM.EN);

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.DRINK, this._drink.bind(this));
    }
}