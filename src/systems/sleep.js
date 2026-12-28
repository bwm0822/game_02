import TimeSystem from './time.js'
import Inn from './inn.js'
import ScheduleManager from '../manager/schedule.js'
import Ui from '../ui/uicommon.js'
import Utility from '../core/utility.js'
import {GM, UI} from '../core/setting.js'
import {MAX_SLEEP} from '../data/sleepplan.js'

//--------------------------------------------------
// 玩家睡覺(docs/sleep.md)：床的「休息」→ open(床) 開面板 → start(床, 起床時刻) 躺下、畫面變暗、時間一段一段快轉 → 下床、存檔
//  回合停在玩家等輸入，時間由這裡推進；畫面上有作息的 NPC 先交回背景(ScheduleManager.detach)，醒來才重擺
//--------------------------------------------------
const STEP = 10;            // 一次推進幾分鐘
const TOTAL_MS = 2500;      // 整段快轉大約演多久
const STEP_MS = 200;        // 一段最多停多久(睡很短時不要拖)
const CAUGHT_FAV = -5;      // 被床的主人抓到扣的好感

const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);

export default class Sleep
{
    static busy = false;

    static _msg(text) {Ui.get(UI.TAG.MESSAGE).push(text);}

    // 戰鬥中、有敵人察覺、餓到或渴到 100%＝不能睡
    static _blocked()
    {
        const why = GM.player.threatened() ? '_sleep_threat' : GM.player.starving ? '_sleep_starving' : null;
        if(why) {this._msg(why.lab());}
        return !!why;
    }

    static open(bed)
    {
        if(this.busy || this._blocked() || !Inn.canUse(bed.bb.rent)) {return;}
        Ui.on(UI.TAG.SLEEP, bed);
    }

    static stop() {this._stop = true;}

    static async start(bed, until)
    {
        const p = GM.player, scene = p.scene;
        if(this.busy || !bed.scene || p.sta!==GM.ST.IDLE || this._blocked()) {return;}
        until = Math.min(until, _now() + MAX_SLEEP, Inn.until(bed.bb.rent));
        if(until <= _now()) {return;}

        const dark = Ui.get(UI.TAG.SLEEPING);
        const key = bed.bb.name ? `${scene.mapName}:${bed.bb.name}` : null;     // 作息路網的節點，床的主人＝作息停在這裡的人
        let owner = null;
        this.busy = true;
        this._stop = false;
        bed.lie(p);
        await dark.start();

        ScheduleManager.detach();
        ScheduleManager.hold = true;
        try
        {
            const ms = Math.min(STEP_MS, TOTAL_MS / Math.ceil((until - _now()) / STEP));
            while(!this._stop && !owner && _now() < until)
            {
                const dt = Math.min(STEP, until - _now());
                await TimeSystem.inc(dt);
                p.passTime(dt);
                if(p.starving) {break;}     // 餓醒、渴醒，不會在睡夢中死掉
                owner = key && ScheduleManager.restingAt(key);
                await Utility.delay(ms);
            }
        }
        finally
        {
            p.wake();       // 先下床，床的主人才躺得上去
            ScheduleManager.hold = false;
            ScheduleManager.update();
            const ent = owner && scene.roles.find(r=>r.id===owner);
            if(ent)
            {
                ent.addFavor?.(p.id, CAUGHT_FAV);
                this._msg('_sleep_caught'.lab({who:ent.label}));
            }
            p.emit(GM.EVT.REFRESH);
            scene.save();
            this.busy = false;
            await dark.done();
            if(ent?.scene) {ent.speak?.('_sleep_mine'.lab(), {duration:3000});}
        }
    }
}
