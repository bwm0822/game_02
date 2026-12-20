import Com from './com.js'
import {GM,GS} from '../core/setting.js'
import Utility from '../core/utility.js'
const _tag = 'busy';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : busy
// 功能 : 持續動作(docs/fishing.md §3)：bb.sta=BUSY 期間玩家不等輸入，每回合呼叫 action.step()、再停 action.speed ms，回合照常往下走
//  action 由發起的一方提供：
//    speed      每回合停幾 ms(真實時間)
//    step()     每回合一次，回傳 'done' 結束、其他＝繼續；可以是 async(例如在裡面等玩家反應)
//    click(pt)  BUSY 中玩家點畫面，回傳 true＝它處理掉了，否則＝取消
//    stop(why)  結束時收尾，why＝'done'／'cancel'／'hurt'／'threat'／'save'／'replace'
//  受傷、進入戰鬥、有敵對角色察覺到自己＝自動中斷
//--------------------------------------------------
export class COM_Busy extends Com
{
    get tag() {return _tag;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _start(action)
    {
        const {root,bb} = this.ctx;
        if(this._act) {this._stop('replace');}
        root.wake?.();
        this._act = action;
        bb.sta = GM.ST.BUSY;
        root._resume?.();
    }

    async _step()
    {
        const a = this._act;
        if(!a) {return;}
        if(this._threat()) {this._stop('threat'); return;}
        const r = await a.step?.();
        if(this._act !== a) {return;}
        if(r === 'done') {this._stop('done'); return;}
        await Utility.delay(a.speed ?? 100);
    }

    _stop(why='cancel')
    {
        const a = this._act;
        if(!a) {return;}
        this._act = null;
        const {bb} = this.ctx;
        if(bb.sta === GM.ST.BUSY) {bb.sta = GM.ST.IDLE;}
        a.stop?.(why);
    }

    _click(pt)
    {
        if(!this._act) {return;}
        if(!this._act.click?.(pt)) {this._stop('cancel');}
    }

    _threat()
    {
        const {root} = this.ctx;
        if(GS.mode === GM.MODE.COMBAT) {return true;}
        return (root.scene?.roles ?? []).some(r=>r !== root && r.isAlive && r.bb?.sensePlayer === root
                                                && (r.ctx?.fav?.() ?? 0) <= GM.FAV.HATE);
    }

    // 原地等 minutes 分鐘(遊戲時間)，每回合 1 分鐘
    _idleFor(minutes, speed=20)
    {
        const {root} = this.ctx;
        let left = Math.max(1, Math.round(minutes));
        root.pop?.('⏳', {duration:-1});
        this._start({
            speed,
            step: ()=>--left <= 0 ? 'done' : 'go',
            click: ()=>false,
            stop: ()=>root.pop?.(),
        });
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.busy = this._start.bind(this);
        root.busyStep = this._step.bind(this);
        root.stopBusy = this._stop.bind(this);
        root.busyClick = this._click.bind(this);
        root.idleFor = this._idleFor.bind(this);
        root.threatened = this._threat.bind(this);
        this.addRt('isBusy', {get:()=>!!this._act});

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.DAMAGE, ()=>this._stop('hurt'));
    }
}
