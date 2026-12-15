import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'manu';


//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : manu
// 功能 : 工作站(docs/crafting-plan.md)：act craft＝通知 scene 開製作面板，配方看 recipe.json 的 at＝工作站名(usage.json 的 station)
//  工作站不存東西；舊存檔(manu.storage)放在裡面的材料，玩家下次用它時還回包包(滿了掉在地上)
//--------------------------------------------------
export class COM_Manu extends Com
{
    get tag() {return _tag;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _giveBack(taker)
    {
        const {send, dropItem} = this.ctx;
        for(const it of this._legacy ?? [])
        {
            const remain = taker?.receive?.({...it}) ?? it.count;
            if(remain > 0) {dropItem({...it, count:remain});}
        }
        if(this._legacy?.length) {send('msg', '_craft_return'.lab());}
        this._legacy = null;
    }

    _craft(taker)
    {
        const {send, root} = this.ctx;
        if(!taker?.isPlayer) {return;}
        this._giveBack(taker);
        send('craft', root);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 1.提供 [外部操作的指令]
        root._setAct(GM.CRAFT, ()=>GM.EN);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.CRAFT, this._craft.bind(this));
    }

    //------------------------------------------------------
    // 提供 載入、儲存的功能，上層會呼叫
    //------------------------------------------------------
    load(data)
    {
        const items = data?.[_tag]?.storage?.items?.filter(it=>it?.id && it.count > 0);
        if(items?.length) {this._legacy = items;}
    }

    save() {return this._legacy?.length ? {[_tag]:{storage:{items:this._legacy}}} : {};}
}
