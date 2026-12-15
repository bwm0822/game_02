import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
const _tag = 'board';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : board
// 功能 : 委託板(docs/guild-plan.md)：act board＝通知 scene 開 UiBoard(委託板模式：只能接、放棄，回報要找櫃台人員)
//  屬於哪個組織＝prefab 的 org(沒寫＝org.json 第一個)；不存東西，布告／進行中都在 Guild
//--------------------------------------------------
export class COM_Board extends Com
{
    get tag() {return _tag;}

    get org() {return DB.prefab(this.ctx.bb.prefab)?.org ?? Object.keys(DB.orgs())[0];}

    _open(taker)
    {
        if(!taker?.isPlayer) {return;}
        this.ctx.send('board', this.org, 'board');
    }

    bind(root)
    {
        super.bind(root);
        root._setAct(GM.BOARD, ()=>GM.EN);
        root.on(GM.BOARD, this._open.bind(this));
    }
}
