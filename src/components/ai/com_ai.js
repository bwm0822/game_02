import Com from '../com.js'
import TimeSystem from '../../systems/time.js'
import {BehSchedule} from './behschedule.js'
import {BehAttack} from './behattack.js'
import {BehIdle} from './behidle.js'
import {BehFlee} from './behflee.js'
import {BehChase} from './behchase.js'
import {BehTest} from './behtest.js'
import {BehInvestigate} from './behinvestigate.js'
import {BehRespond} from './behrespond.js'
import {BehApproach} from './behapproach.js'
import {BehRetreat} from './behretreat.js'
import {BehReturn} from './behreturn.js'
import {BehWindup} from './behwindup.js'
import Story from '../../systems/story.js'
import {GM} from '../../core/setting.js'
import {T,dlog,dtable} from '../../core/debug.js'

// 防止被動到（Object.freeze）
// 不能增刪屬性：AI_CD.NEW = 'x' 會失敗
// 不能改值：AI_CD.TAUNT = 'roar' 會失敗（嚴格模式下丟錯）
const AI_CD = Object.freeze({ 
        FLEE:'flee', TAUNT:'taunt', PATROL:'patrol', 
        WANDER:'wander', SENSE:'sense', SNARL:'snarl',  
        GREET:'greet', CHIRP:'chirp', FLOCK:'flock'
    });


// 回合制冷卻：以 TimeSystem.ticks（回合數）判定
export class Cooldown 
{
    constructor() { this.map = new Map(); }   // key -> nextTurn
    ready(key, cdTurns = 1, nowTurn = TimeSystem.ticks) 
    {
        const nextTurn = this.map.get(key) ?? -Infinity;
        if (nowTurn >= nextTurn) 
        {
            this.map.set(key, nowTurn + cdTurns);
            return true;
        }
        return false;
    }
    remaining(key, nowTurn = TimeSystem.ticks) 
    {
        const nextTurn = this.map.get(key) ?? -Infinity;
        return Math.max(0, nextTurn - nowTurn);
    }
    set(key, nextTurn) { this.map.set(key, nextTurn); }
    reset(key) { this.map.delete(key); }
    clear() { this.map.clear(); }
}


// --- 決策器：Utility 選最高分，然後執行 ---
// 你也可以在這裡加上「分數門檻」、「次佳備援」等策略
class UtilityDecider 
{
    decide(ctx, behaviors) 
    {
        let best = null;
        let logs = [];
        for (const b of behaviors) 
        {
            const [s, why] = b.score(ctx);
            logs.push([b.name, s, why]);
            if (!best || s > best.score) best = { beh: b, score: s, why };
        }
        return { best, logs };
    }
}

// --- 狀態機（可選）：把「正在施法」「硬直」等暫時狀態抽象化 ---
class StateMachine 
{
    constructor() { this.state = 'idle'; }
    canAct() { return this.state !== 'stun' && this.state !== 'casting'; }
    set(s) { this.state = s; }
}

//--------------------------------------------------
// 類別 : 元件(component) 
// 標籤 : ai
// 功能 :
//  1. 控制 NPC 的行為
//  2. 透過 bb.cAI 來傳遞訊息
//--------------------------------------------------
// 行為權重表
const wTBL =
{
    aggressive      : {flee:0,   attack:3.0, idle:1.0},   // wolf: 主動攻擊
    skittish        : {flee:3.0, attack:0,   idle:1.0},   // horse: 看到就逃
    passive_fighter : {flee:0,   attack:2.0, idle:1.0},   // 村民: 反擊不逃
    passive_coward  : {flee:2.0, attack:0,   idle:1.0},   // 村民: 逃跑不反擊
    // weak            : {flee:2.0, attack:1.0, idle:1.0},
    // default         : {flee:1.0, attack:2.0, idle:1.0},
}

const _tag = 'ai';
export class COM_AI extends Com
{
    constructor() 
    {
        super();

        this.cd = new Cooldown();
        // this.bb = makeBlackboard(role);
        this.sm = new StateMachine();
        this.decider = new UtilityDecider();
    }

    get tag() {return _tag;}  // 回傳元件的標籤
    get ctx() {return {...super.ctx, 
                        cd:this.cd,
                        sm:this.sm, 
                        tick:TimeSystem.ticks};}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _init()
    {
        // 取得 behavior 權重
        const{bb} = this.ctx;
        const w = this._getBehWeight(bb);

        // 行為清單（可自由增刪/調整權重）
        this.behaviors =
        [
            // new BehDrinkPotion({ weight: 1.0 }),
            new BehWindup({weight:5}),
            new BehRetreat({weight:3.5}),
            new BehFlee({weight:w.flee}),
            new BehAttack({weight:w.attack}),
            new BehInvestigate({weight:1.5}),
            new BehRespond({weight:1.4}),
            new BehApproach({weight:1.3}),
            new BehReturn({weight:1.2}),
            new BehIdle({weight:w.idle}),
            // new BehChase({minInterval:2}),
            // new BehPatrol({ weight: 0.6 }),
            // new BehTest(),
            new BehSchedule(),
        ];
    }

    _getBehWeight(bb) {return wTBL[bb.meta.style]??wTBL.passive_fighter;}

    _preUpdateBlackboard(ctx) 
    {
        // 例如：若沒有 target，找一個最近敵人
        if (!ctx.bb.target) 
        {
            const t = ctx.senses.findNearestEnemy();
            if (t) ctx.bb.target = t;
        }
        // 更新 lastSeen
        if (ctx.bb.target) ctx.bb.lastSeen.set(ctx.bb.target.id ?? ctx.bb.target, ctx.tick);
    }

    _updateBB(ctx)
    {
        const{bb,root}=ctx;
        const saw = bb.seePlayer;
        bb.sensePlayer = root.sensePlayer?.();
        bb.seePlayer = bb.sensePlayer ? root.canSee?.(bb.sensePlayer) : false;
        if(bb.seePlayer && !saw) {Story.onSee(root);}
        if(bb.sensePlayer && root.rally) {bb.alarmPos = null; root.rally();}
    }

    // 看到玩家就會打：主動攻擊的，或被討厭而且會還手的
    _isHostile()
    {
        const {bb, fav} = this.ctx;
        return this._getBehWeight(bb).attack > 0 && (bb.meta.style==='aggressive' || fav() <= GM.FAV.HATE);
    }

    // 回合主流程
    async _think() 
    {
        const ctx = this.ctx;
        const {bb} = this.ctx;

        // 狀態不可行動 → 嘗試恢復/等待
        if (!this.sm.canAct()) 
        {
            dlog(T.AI,bb.id)('[AI] cannot act, state=', this.sm.state);
            return { ok:false, note:'wait' };
        }

        // 事前黑板更新（可選）
        // this._preUpdateBlackboard(ctx);
        this._updateBB(ctx);

        // 決策
        const { best, logs } = this.decider.decide(ctx, this.behaviors);
        dtable(T.AI,bb.id)(logs.map(([n,s,w]) => ({ behavior:n, score:s.toFixed(3), why:w })));

        if (!best || best.score <= 0) 
        {
            bb.sta=GM.ST.IDLE;
            dlog(T.AI,bb,id)('[AI] no viable behavior');
            return { ok:false, note:'idle' };
        }

        bb.beh = best.beh.name;

        // 執行
        const res = await best.beh.act(ctx);
        dlog(T.AI,bb.id)(`[AI] do ${best.beh.name} ->`, res);
        return { ...res, chosen: best.beh.name, score: best.score };
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root) 
    {
        super.bind(root);

        this._init();

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.think = this._think.bind(this);
        root.isHostile = this._isHostile.bind(this);
        root.approach = (node)=>{this.ctx.bb.approach = node;};

        // 3.註冊(event)給其他元件或外部呼叫
        // root.on('think', this._think.bind(this));
        root.on(GM.EVT.UNDERATK, (id)=>{if(id===GM.player?.id) {this.ctx.bb.hurtByPlayer = true;}});
    }

}



