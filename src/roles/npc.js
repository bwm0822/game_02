import {RoleView} from '../components/view.js'
import {COM_Inventory} from '../components/com_inventory.js'
import {COM_Anim} from '../components/com_anim.js'
import {COM_Action} from '../components/com_action.js'
import {COM_Nav} from '../components/com_nav.js'
import {COM_AI} from '../components/ai/com_ai.js'
import {COM_Sense} from '../components/com_sense.js'
import {COM_Disp} from '../components/com_disp.js'
import {COM_Talk} from '../components/com_talk.js'
import {COM_Trade} from '../components/com_trade.js'
import {COM_Stats} from '../components/com_stats.js'
import {COM_Sleep} from '../components/com_sleep.js'
import {COM_Schedule} from '../components/com_schedule.js'
import {COM_Alarm} from '../components/com_alarm.js'
import {COM_Rally} from '../components/com_rally.js'
import {COM_Windup} from '../components/com_windup.js'
import {COM_Favor} from '../components/com_favor.js'
import {COM_Ability} from '../components/com_ability.js'
import {COM_Stolen} from '../components/com_stolen.js'
import {COM_Loot} from '../components/com_loot.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import Role from './role.js'
import Remains from '../items/remains.js'
import Story from '../systems/story.js'
import Guild from '../systems/guild.js'
import {expKill} from '../core/level.js'
import {T,dlog} from '../core/debug.js'

export class Npc extends Role
{
    get ctx() {return {...super.ctx,
                        fav: this._favor.bind(this)};}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------

    async _updateTime() 
    {
        super._updateTime();

        const {emit, root}=this.ctx;

        if(!this.isAlive) 
        { 
            if(this._latency--<=0) {this._remove();}
            // else {root.fadout?.();}
        }
        else
        {
            // emit('turnend');
        }
    }

    _remove()
    {
        this.unregTS();
        if(this.bb.sta===GM.ST.DEATH) {this._leaveRemains();}
        
        super._remove();
    }

    _leaveRemains()
    {
        const items = this.storage?.items.filter(itm=>itm && itm.count>0);
        if(!items?.length) {return;}
        const p = this.posG;
        new Remains(this.scene,p.x,p.y).init_runtime({inv:{storage:{capacity:-1,items}}});
    }

    _ondead(attacker)
    {
        this.strip?.();
        this.ctx.bb.sta=GM.ST.DEATH;
        this._latency = 5;
        Story.onKill(this.id, this.qid);
        Guild.onKill(this.id, this.qid, attacker);
        if(attacker && attacker===GM.player) {attacker.gainExp?.(expKill(this.bb.meta));}
        // option
        this._delAct(GM.OBSERVE);
        this._delAct(GM.ATTACK);
    }

    _favor()
    {
        return this.getFavor?.(GM.player.id);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    init_prefab(id,modify=true)
    {     
        if(!super.init_prefab(id)) {return;}
        // this._registerTimeSystem();     // 註冊 TimeSystem
        this.regTS();     // 註冊 TimeSystem

        // 設定 bb
        const{bb}=this.ctx;
        bb.meta = DB.role(this.bb.id);  // 取得roleD，放入bb.meta，view元件會用到
        bb.isStatic = false;            // 設成 dynamic body，view 元件會參考
        bb.interactive = true;          // 設成 可互動，view 元件會參考

        // 加入元件
        this.addCom(new RoleView(this.scene),{modify:modify})
            .addCom(new COM_Inventory(),{enable:bb.meta.inv!==undefined || bb.meta.loot!==undefined})
            .addCom(new COM_Anim())
            .addCom(new COM_Action())
            .addCom(new COM_Nav())
            .addCom(new COM_AI())
            .addCom(new COM_Sense())
            .addCom(new COM_Stats())
            .addCom(new COM_Disp())
            .addCom(new COM_Talk())
            .addCom(new COM_Trade(),{enable:bb.meta.trade===true})
            .addCom(new COM_Sleep())
            .addCom(new COM_Schedule())
            .addCom(new COM_Alarm(),{enable:!bb.meta.animal})   // 要排在 COM_Favor 前面：UNDERATK 判斷正當防衛要讀扣分前的好感度
            .addCom(new COM_Rally(),{enable:bb.meta.style==='aggressive'})
            .addCom(new COM_Favor())
            .addCom(new COM_Ability())
            .addCom(new COM_Windup())
            .addCom(new COM_Stolen(),{enable:bb.meta.inv!==undefined})
            .addCom(new COM_Loot())
        

        // 綁定 API
        this.exit = ()=>{this._exiting=true;};   // exit 是在自己的 think() 裡被呼叫，要等回合跑完(TURNEND)才能 _remove()
            
        // 註冊 event
        this.on(GM.EVT.ONDEAD, this._ondead.bind(this));

        // 載入
        bb.home = {x:this.x, y:this.y};     // 地圖上原本的位置(存檔會換成上次離開時的)，敵人跟丟玩家後走回來
        this.load();
        this.equip?.();

        // option
        this._setAct(GM.OBSERVE,()=>GM.EN);
        this._setAct(GM.ATTACK,()=>GM.EN);

        // 檢查是否死亡
        if(!this.isAlive) {this.emit(GM.EVT.ONDEAD, null, true);}
        
    }

    init_runtime(id) { this.init_prefab(id,false); }

    async cmd_move()
    {
        await this.move?.();
        
        const{bb}=this.ctx;

        if(bb.cACT.st==='reach')
        {
            if(bb.go&&bb.go.act) {bb.sta=GM.ST.ACTION;}
            else {bb.sta=GM.ST.IDLE;}
        }
        else if(bb.cACT.st==='blocked')
        {
            await this.checkBlock?.();
        }
        else
        {
            this.closeDoorIfNeed?.();
        }
    }

    async process()
    {
        if(!this.isAlive) {return;}
        const{emit,aEmit,bb}=this.ctx;
        await aEmit(GM.EVT.TURNSTART);
        if(this.isAlive&&!this.total.states.ctrl) {await this.think?.();}
        if(bb.sta===GM.ST.IDLE) {this.anim_idle?.(true);}
        emit(GM.EVT.TURNEND);
        if(this._exiting) {this.save(); this._remove();}   // 走出地圖前先存(背包、好感度…)，不然離開期間的變動會遺失
    }
    
}