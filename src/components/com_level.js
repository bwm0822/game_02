import Com from './com.js'
import DB from '../data/db.js'
import AudioManager from '../manager/audio.js'
import {GM} from '../core/setting.js'
const _tag = 'level';
const TOOL = 'hoe';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : level
// 功能 : 剷平(usage tilled＝玩家開墾的田，docs/farming.md「開墾」)：要鋤頭(taker.takeTool)，走過去揮一下，物件整個移除；
//  有作物(root.farm)先問，作物直接沒了
//--------------------------------------------------
export class COM_Level extends Com
{
    get tag() {return _tag;}

    async _level(taker)
    {
        const {root, send} = this.ctx;
        const putDown = taker.takeTool?.(TOOL);
        if(!putDown) {return false;}
        const farm = root.farm;
        if(farm)
        {
            const crop = DB.item(DB.item(farm.seed)?.grow?.out?.id)?.lab ?? farm.seed;
            const ok = await new Promise(res=>send('confirm', '_level_confirm'.lab({crop}), res));
            if(!ok) {putDown(); return false;}
        }
        await taker.anim_melee?.(root, ()=>AudioManager.chop());
        putDown();
        if(!root.scene) {return false;}
        send('msg', '_level_done'.lab());
        root._remove();
        return true;
    }

    bind(root)
    {
        super.bind(root);
        root._setAct(GM.LEVEL, ()=>GM.EN);
        root.level = this._level.bind(this);
        root.on(GM.LEVEL, this._level.bind(this));
    }
}
