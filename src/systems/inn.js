import Record from '../infra/record.js'
import Quality from './quality.js'
import TimeSystem from './time.js'
import Ui from '../ui/uicommon.js'
import {UI} from '../core/setting.js'
import {checkoutAt} from '../data/sleepplan.js'
import {clockText} from '../ui/timetext.js'

//--------------------------------------------------
// 訂房(docs/sleep.md)：Tiled 的床寫 rent＝一個 quality 名稱(story.json 宣告)，1＝訂了房能睡、0＝沒訂
//  到期時間存 Record.game.rent = {<quality>:絕對分鐘}，時間前進時過期就歸 0；付錢寫在對話卡的 effects
//--------------------------------------------------
const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);

export default class Inn
{
    static get _rent() {return Record.game.rent ??= {};}

    // 沒有 rent 的床＝不用訂房
    static canUse(key) {return !key || this.until(key) > _now();}

    // 房間用到什麼時候；不用訂房＝Infinity、沒訂＝0
    static until(key) {return key ? this._rent[key] ?? 0 : Infinity;}

    // 對話指令 rent <key>：訂房(已經訂了＝不延長，只再說一次退房時間)
    static rent(key)
    {
        if(!this.canUse(key))
        {
            this._rent[key] = checkoutAt(_now());
            Quality.set(key, 1);
        }
        Ui.get(UI.TAG.MESSAGE)?.push('_inn_until'.lab({time:clockText(this.until(key))}));
    }

    static onTime()
    {
        for(const [key, until] of Object.entries(this._rent))
        {
            if(until > _now()) {continue;}
            delete this._rent[key];
            Quality.set(key, 0);
        }
    }
}
