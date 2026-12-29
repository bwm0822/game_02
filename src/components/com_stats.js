import Com from './com.js'
import {GM,GS} from '../core/setting.js';
import DB from '../data/db.js';
import {T,dlog} from '../core/debug.js'
import Utility from '../core/utility.js';
import {innate, luckRate} from '../core/level.js';
const _tag = 'stats';

const SLEEP_RATE = 0.25;    // 睡覺時飢餓口渴增加的速度(醒著＝1)
const REGEN_TURNS = 5;      // 自然回血：每幾回合 +1
const HUNGRY = 70;          // 飢餓、口渴都低於這個%才會自然回血
const STARVE = 100;         // 到這個%每回合扣血(飢餓、口渴各 1)

const LEGACY_EFFECT_ICONS = {
    burn: ['🔥', 'st-burn'],
    frostbite: ['❄️', 'st-ice'],
    poison: ['☠️', 'st-poison'],
    stun: ['💫', 'st-stun'],
    bleed: ['🩸', 'st-bleed'],
    strong: ['💪', 'st-boost'],
};

function _baseHPMAX(base) {return Math.round((base[GM.CON] || 0) * 10);}     // HPMAX = CON x 10
const _atkKey = (sub, type)=>sub.includes('staff') ? GM.INT : sub.includes('bow') || type!==GM.MELEE ? GM.DEX : GM.STR;    // 攻擊看哪個五圍：法杖＝智力、弓＝敏捷、其他＝力量
function _baseDEF(base) {return (base[GM.CON] || 0);}                        // 物防 = CON
function _baseACC(base) {return 1;}                                          // 準確 = 1
function _baseEVA(base) {return (base[GM.DEX] || 0) * 0.01;}                 // 閃避 = DEX x 0.01
function _baseCRI(base) {return Math.min(0.5, (base[GM.DEX] || 0) * 0.01);}  // 每點 DEX +1% 暴擊，上限 50%
function _baseCRD(base) {return 1.5;}                                       // 基礎暴擊傷害倍率 = 1.5
function _baseRES(base) {return { [GM.FIRE_RES]: 0, [GM.ICE_RES]: 0, [GM.POISON_RES]: 0, [GM.PHY_RES]: 0 };}


function _derivedStats(base, meta, sub) 
{
    const out = {};

    // 1) Vital & resource
    if (base[GM.HPMAX]===undefined) {out[GM.HPMAX] = _baseHPMAX(base);}
    if (base[GM.TYPE]===undefined) {out[GM.TYPE] = meta[GM.TYPE] || GM.MELEE; }
    if (meta[GM.ANIM]) {out[GM.ANIM] = meta[GM.ANIM];}

    // 2) Combat basics
    if (base[GM.ATK]===undefined) {out[GM.ATK] = (base[_atkKey(sub, base[GM.TYPE] ?? out[GM.TYPE])] || 0) * 1.5 + (meta[GM.ATK] || 0);}
    if (base[GM.DEF]===undefined) {out[GM.DEF] = (meta[GM.DEF] || 0) + _baseDEF(base);}
    if (base[GM.RANGE]===undefined) {out[GM.RANGE] = (meta[GM.RANGE] || 1);}
    if (base[GM.ACC]===undefined) {out[GM.ACC] = _baseACC(base);}                                           
    if (base[GM.EVA]===undefined) {out[GM.EVA] = _baseEVA(base);}                             
    
    // 3) Critical
    if (base[GM.CRI]===undefined) {out[GM.CRI] = _baseCRI(base);}             
    if (base[GM.CRD]===undefined) {out[GM.CRD] = _baseCRD(base);}                                                

    // 4) Resistances
    out.resists = {..._baseRES(base), ...base.resists};

    return out;
}

function _calcMods(eff, mods, {_scope, _stage, _type, _weaponSub}={})
{
    const {scope, stage, key, a, m, type, reqClass} = eff;
    if (scope && scope !== _scope) {return;} // 條件不符，跳過
    if (stage && stage !== _stage) {return;} // 條件不符，跳過
    if (_type && type !== _type) {return;} // 條件不符，跳過
    if (reqClass && !_weaponSub?.includes(reqClass)) {return;} // 裝備武器的 cat_sub 不含要求的類別，跳過

    if(GM.BASE.includes(key)) // 基礎屬性
    {        
        if(a) { mods.basA[key] = (mods.basA[key] || 0) + a };
        if(m) { mods.basM[key] = (mods.basM[key] || 0) + m };
    }
    else    // 次級屬性、抗性
    {
        if(a) { mods.derA[key] = (mods.derA[key] || 0) + a };
        if(m) { mods.derM[key] = (mods.derM[key] || 0) + m };
    }
}

function equippedWeaponSub(equips)   // 取得目前裝備武器的 cat_sub（如 ['sword']）
{
    if(!equips) {return [];}
    for(let equip of equips)
    {
        if(!equip) {continue;}
        let eq = DB.item(equip.id??equip);
        if(eq?.cat===GM.CAT.WEAPON) {return eq.cat_sub ?? [];}
    }
    return [];
}

function _metaOfEquips(equips)   // 取得裝備基本屬性
{
    const meta={};
    if(!equips) {return meta;}
    for(let equip of equips)
    {
        if(!equip) {continue;}
        let eq = DB.item(equip.id??equip);
        for(let[k,v] of Object.entries(eq))
        {
            if(k===GM.DEF)  // 裝備防禦會累加
            {
                meta[k] = (meta[k]||0)+ v;
            }
            else if(GM.COMBAT.includes(k) || k===GM.ANIM)
            {
                meta[k] = v;
            }
        }
    }

    return meta;
}

// 施法(技能沒設 weapon)時，武器身上帶 stage 的效果(atk 的命中修正、hit 的附加效果)不生效；普攻(沒有 skill)算武器攻擊
function _equipEffects(dat, skill)
{
    const effects = dat?.effects ?? [];
    if(dat?.cat!==GM.CAT.WEAPON || !skill || skill.weapon) {return effects;}
    return effects.filter(eff=>!eff.stage);
}

function _getMods(bb, attacker, skill, stage)
{
    const mods={ basA:{}, basM:{}, derA:{}, derM:{} }
    const weaponSub = equippedWeaponSub(bb.equips);

    // 1. from equips
    bb.equips?.forEach(eq=>{
        if(!eq) {return;}
        const dat = DB.item(eq.id??eq);
        dat?.mods?.forEach(eff=>_calcMods(eff, mods,{_scope:'self'}))
        _equipEffects(dat, skill).forEach(eff=>_calcMods(eff, mods, {_scope:'self', _stage:stage, _type:'mod'}));
    });

    // 2. from active effects
    bb.actives?.forEach(eff=>_calcMods(eff, mods));

    // 3. from attacker
    attacker?.effs.forEach(eff=>_calcMods(eff, mods, {_scope:'target', _stage:'atk', _type:'mod'}));

    // 4. from learned passive abilities
    bb.abilities && Object.keys(bb.abilities).forEach(id=>{
        const ab = DB.ability(id);
        if(ab?.mode!==GM.PASSIVE) {return;}
        ab.effects?.forEach(eff=>_calcMods(eff, mods, {_weaponSub:weaponSub}));
    });

    return mods;
}

function _getEffs(bb, skill)
{
    const effs=[];
    // from equips
    bb.equips?.forEach(eq=>{
        if(!eq) {return;}
        const dat = DB.item(eq.id??eq);
        _equipEffects(dat, skill).forEach(eff=>effs.push(eff));
    });

    // 角色自己的(role.json 的 effects)：只有普攻
    if(!skill) {bb.meta?.effects?.forEach(eff=>effs.push(eff));}

    // from skill
    skill?.effects?.forEach(eff=>effs.push(eff));

    return effs;
}

function _getStats(base, mods, meta, effs, sub)
{
    // 1. adjust Base
    for (const [k, v] of Object.entries(mods.basA)) {base[k] = (base[k] || 0) + v;}
    for (const [k, v] of Object.entries(mods.basM)) {base[k] = (base[k] || 0) * (1 + v);}

    // 2. get Derived from adjusted Base
    const derived = _derivedStats(base, meta, sub);

    // 3. adjust Derived（抗性放在 derived.resists 底下）
    const slot = (k) => GM.RESIST.includes(k) ? derived.resists : derived;
    for (const [k, v] of Object.entries(mods.derA)) {const o = slot(k); o[k] = (o[k] || 0) + v;}
    for (const [k, v] of Object.entries(mods.derM)) {const o = slot(k); o[k] = (o[k] || 0) * (1 + v);}

    // 4. 合併：base 值優先，derived 補空位
    return {...derived,...base, resists:derived.resists, effs};

}


//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : stats
// 功能 : 角色屬性、衍生屬性、HP/MP、抗性、受傷/治療、DoT
//--------------------------------------------------
export class COM_Stats extends Com
{
    constructor(init={}) 
    {
        super();
        // --- 基礎屬性（可依你資料庫載入覆蓋） ---
        this.baseStats = {...GM.BASE_DEF};

        this._states = {
            [GM.HP]:_baseHPMAX(this.baseStats),
            [GM.HUNGER]:0,  // max:100%
            [GM.THIRST]:0,  // max:100%
            [GM.CTRL]: false,
        };
        this._actives = [];     // 作用中的 effects
        this._tmp = [];         // 這回合給自己的效果，TURNEND 才加入(一招打多個目標會分好幾次加)
        this._dirty = true;     // 標記屬性需要重算
        this._regen = 0;        // 自然回血累積的回合數
    }

    get tag() { return _tag; }


    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _setDirty() {this._dirty = true;}


    // 只算不存：不動快取、目前生命(hover 顯示命中率用)
    _calcStats({attacker, stage, skill}={})
    {
        const {bb} = this.ctx;

        // 取得裝備基本屬性，如:攻擊、防禦、攻擊類型、距離...等
        const meta = _metaOfEquips(bb.equips);

        // 1) 淺層拷貝 [基礎屬性]
        const base = {...this.baseStats};
        for(const [k, v] of Object.entries(bb.alloc ?? {})) {base[k] += v;}     // 升級配的點(com_exp.js)

        // 2) 計算 [裝備/技能] mods
        const mods = _getMods(bb, attacker, skill, stage);

        // 3) 取得 [裝備/技能] effs
        const effs = _getEffs(bb, skill);

        // 4) 取得 stats
        return _getStats(base, mods, meta, effs, equippedWeaponSub(bb.equips));
    }

    _getTotalStats({attacker, stage, skill}={})
    {
        // stage: attack/hit

        // 有參數傳入，強制重算
        if(attacker || stage || skill) {this._dirty = true;} 
        // 已經是最新的，直接回傳
        if(!this._dirty) {return this._total;} 
        // 重算後，標記為最新
        this._dirty = false; 

        const {bb} = this.ctx;

        dlog(T.NORMAL,bb.id)('stage:', stage,'attacker:', attacker);
        const stats = this._calcStats({attacker, stage, skill});

        // 最後合併狀態，並確保當前生命值不超過最大值
        this._states[GM.HP] = Math.min(stats[GM.HPMAX], this._states[GM.HP]);
        stats.states = this._states;
        
        // 儲存 stats
        this._total = stats;

        dlog(T.NORMAL,bb.id)(stats);
        
        return stats;
    }

    _takeDamage(dmg, attacker)
    {
        const alive = this._states[GM.HP] > 0;

        const {root,emit}=this.ctx;

        switch(dmg.type)
        {
            case GM.CRIT:
                root.popup?.(`${'crit'.lab()} ${dmg.amount}`, '#f00', '#fff');
                root.anim_hit?.(attacker);
                this._states[GM.HP] = Math.max(0, this._states[GM.HP]+dmg.amount);
                // console.log(`${this.name} 受到 ${dmg.amount} 暴擊傷害`);
                break;
            case GM.EVA:
                root.popup?.(GM.EVA.lab(), '#0f0', '#000');
                break;
            case GM.MISS:
                root.popup?.(GM.MISS.lab(), '#0f0', '#000');
                break;
            default:
                root.popup?.(dmg.amount, '#f00', '#fff');
                root.anim_hit?.(attacker);
                this._states[GM.HP] = Math.max(0, this._states[GM.HP]+dmg.amount);
                // console.log(`${this.name} 受到 ${dmg.amount} 傷害`);
        }

        emit(GM.EVT.DAMAGE);
        alive && this._states[GM.HP]<=0 && emit(GM.EVT.ONDEAD, attacker ?? dmg.by);
    }

    // ctx＝{by 施加的角色(中招機率看牠的幸運), dmg 這一下的傷害(吸血)}
    _addEffs(effs,scope,stage,{by,dmg}={})
    {
        effs.forEach(eff=>{
            if(eff.type==='mod') {return;}                  // mod，跳過
            if(eff.scope && eff.scope!==scope) {return;}    // scope 條件不符，跳過
            if(eff.stage && eff.stage!==stage) {return;}    // stage 條件不符，跳過
            if(eff.chance!==undefined && Math.random()>=luckRate(eff.chance, by?.total?.luk)) {return;}
            if(eff.type === 'action')
            {
                if(eff.id==='lifesteal')
                {
                    const heal = Math.floor(dmg * (eff.m ?? 0));
                    this._heal(heal);
                }
            }
            else
            {
                const { stage, scope, ...rest} = eff;
                const newEff = {...rest, remaining:eff.dur, ...(by?.isPlayer && {by:'player'})};     // by：被這個效果弄死時算誰殺的，會存檔所以不放物件
                if(eff.consume && this._removeEffs(eff.consume).length)
                {
                    newEff.remaining += eff.bonusDur ?? 0;
                    newEff.dur = newEff.remaining;
                }

                // 先暫存，等到 TurnEnd() 再處理，避免剛加入就被處理
                if(scope==='self') {this._tmp.push(newEff);}
                // 回合已經結束，直接加入 _actives
                else {this._addToActives(newEff);}
            }
        });
    }

    _addToActives(eff)
    {
        const{root,bb}=this.ctx;
        // 處理新加入的效果
        if(eff.ctrl)    // 控制效果同 id 不疊加，只刷新剩餘回合
        {
            root.breakWindup?.();
            const cur = this._actives.find(e=>e.id === eff.id);
            if(cur)
            {
                cur.remaining = Math.max(cur.remaining, eff.remaining);
                root.fxTick?.(eff.id);
                return;
            }
        }
        if(eff.stack && this._actives.filter(e=>e.id === eff.id).length >= eff.stack)
        {
            dlog(T.NPC,bb.id)(`${eff.id} 已達堆疊上限，不加入`);
            return;
        }
        this._actives.push(eff);
        root.fxOn?.(eff.id);   // 常駐特效(fx.json 依 id 查表)，持續到效果結束才消失
        this._setDirty();
    }

    async _processEffs_TurnStart()
    {
        const{root,bb}=this.ctx;

        // 1. 每回合開始先清除控制狀態；控制效果在 TurnStart 扣回合(TurnEnd 不扣)，
        //    剩餘 0 代表已經跳過 dur 次行動，這回合恢復，圖示才會一路顯示到能行動為止
        this._states[GM.CTRL] = false;
        if(bb.sta!==GM.ST.SLEEP) {root.pop?.();}
        this._actives = this._actives.filter(eff => {
            if(!eff.ctrl || eff.remaining > 0) {return true;}
            dlog(T.NORMAL,bb.id)(`${eff.id} 控制效果結束`);
            this._setDirty();
            root.fxOff?.(eff.id);
            return false;
        });

        // 2. 處理作用中的效果
        const ticked = new Set();   // 同 id 疊多層時 tick 動畫每回合只播一次
        this._actives.forEach((eff)=>{
            if(eff.type===GM.DOT || eff.type===GM.HOT) {ticked.add(eff.id);}
            switch(eff.type)
            {
                case GM.DOT:
                {
                    const last = this._actives.findLast(e=>e.id === eff.id);
                    this._takeDamage({amount:this._tickAmount(eff), by:last.by==='player' ? GM.player : null});
                    eff.remaining -= 1;
                    break;
                }
                case GM.HOT:
                {
                    this._heal(this._tickAmount(eff));
                    eff.remaining -= 1;
                    break;
                }
                case GM.DEBUFF:
                case GM.BUFF:
                {
                    if (eff.ctrl)
                    {
                        this._states[GM.CTRL] = true;
                        eff.remaining -= 1;
                        ticked.add(eff.id);
                    }
                    break;
                }
            }
        });
        ticked.forEach(id=>root.fxTick?.(id));


        // 3. 移除 DOT/HOT 過期效果
        this._actives = this._actives.filter(eff => {
            if (!eff.ctrl && eff.remaining <= 0)
            {
                dlog(T.NORMAL,bb.id)(`${eff.key || eff.id} ${eff.type} 效果結束`);
                if(eff.type==='buff'||eff.type==='debuff') {this._setDirty();}
                root.fxOff?.(eff.id);   // 常駐特效隨效果結束一起清除(引用計數，最後一層才真的消失)
                return false;
            }
            return true;
        });

        // 4. 等待所有彈出完成，才繼續下一步
        await root.wait?.();

        // 5. 如果角色已經死亡，清除 pop 效果
        if(this._states[GM.HP] <= 0) { root.pop?.(); }
    }

    _processEffs_TurnEnd()
    {
        // 回合結束處理
        
        // BUFF/DEBUFF的remaining-1 及 移除BUFF/DEBUFF過期效果
        const{root,bb}=this.ctx;
        this._actives = this._actives.filter(eff => {
            if(eff.ctrl) {return true;}
            if(eff.type===GM.BUFF||eff.type===GM.DEBUFF) {eff.remaining -= 1;}
            if (eff.remaining <= 0)
            {
                dlog(T.NORMAL,bb.id)(`${eff.key || eff.id} ${eff.type} 效果結束`);
                if(eff.type==='buff'||eff.type==='debuff') {this._setDirty();}
                root.fxOff?.(eff.id);
                return false;
            }
            return true;
        });

        this._tmp.forEach(eff=>this._addToActives(eff));
        this._tmp=[];
    }

    _updateStates(n=1)
    {
        const{bb}=this.ctx;
        if(!bb.meta.survival || this._states[GM.HP]<=0) {return;}
        this._addSurvival(GM.HUNGER, 0.05*n);
        this._addSurvival(GM.THIRST, 0.25*n);
        this._naturalRegen();
    }

    // 跨過 HUNGRY、STARVE 時各提醒一次；到 STARVE 那一下中斷持續動作
    _addSurvival(key, n)
    {
        const {root,send} = this.ctx;
        const old = this._states[key], now = Math.min(old+n, STARVE);
        this._states[key] = now;
        if(old<STARVE && now>=STARVE) {send('msg', `_${key}_full`.lab()); root.stopBusy?.('hurt');}
        else if(old<HUNGRY && now>=HUNGRY) {send('msg', `_${key}_warn`.lab());}
    }

    // 每回合一次(睡覺＝每分鐘)：戰鬥外、不餓不渴才累積
    _naturalRegen()
    {
        const s = this._states;
        if(GS.mode===GM.MODE.COMBAT || s[GM.HUNGER]>=HUNGRY || s[GM.THIRST]>=HUNGRY || s[GM.HP]>=this._total[GM.HPMAX]) {this._regen = 0; return;}
        if(++this._regen<REGEN_TURNS) {return;}
        this._regen = 0;
        s[GM.HP] = Math.min(this._total[GM.HPMAX], s[GM.HP]+1);
    }

    _starving() {return this._states[GM.HUNGER]>=STARVE || this._states[GM.THIRST]>=STARVE;}

    // 不走 _takeDamage()：那會每回合打斷持續動作，餓的時候就不能煮東西吃了
    _starve()
    {
        const {root,bb,emit} = this.ctx, s = this._states;
        if(!bb.meta.survival || s[GM.HP]<=0) {return;}
        const n = [GM.HUNGER,GM.THIRST].filter(k=>s[k]>=STARVE).length;
        if(!n) {return;}
        s[GM.HP] = Math.max(0, s[GM.HP]-n);
        if(!root.isBusy) {root.popup?.(-n, '#f00', '#fff');}
        if(s[GM.HP]<=0) {root.stopBusy?.('hurt'); emit(GM.EVT.ONDEAD);}
    }

    // 這一跳(DOT/HOT)的量
    _tickAmount(eff)
    {
        const amount = eff.a ?? (eff.m ?? 0) * this._total[GM.HPMAX];
        if(eff.type!==GM.DOT || !eff.elm) {return amount;}
        return amount * (1 - (this._total.resists?.[`${eff.elm}_res`] || 0));
    }

    _removeEffs(id, type)
    {
        const {root} = this.ctx;
        const removed = this._actives.filter(eff=>eff.id===id && (!type || eff.type===type));
        this._actives = this._actives.filter(eff=>!removed.includes(eff));
        removed.forEach(eff=>root.fxOff?.(eff.id));
        if(removed.length) {this._setDirty();}
        return removed;
    }

    _detonateDot(id, bonus)
    {
        this._getTotalStats();
        const effects = this._removeEffs(id, GM.DOT);
        if(!effects.length) {return null;}
        const total = effects.reduce((sum, eff)=>sum + this._tickAmount(eff)*Math.max(0, eff.remaining), 0);
        return Math.round(total * (1 + effects.length * bonus));
    }

    // 睡覺快轉 minutes 分鐘：狀態照回合數一次算完(扣血至少留 1)，飢餓口渴照 SLEEP_RATE、不餓不渴照常自然回血；不跳數字、不播動畫
    _passTime(minutes)
    {
        const {root,emit} = this.ctx;
        this._getTotalStats();
        for(const eff of this._actives)
        {
            if(eff.type!==GM.DOT && eff.type!==GM.HOT) {continue;}
            const hp = this._states[GM.HP] + this._tickAmount(eff) * Math.min(eff.remaining, minutes);
            this._states[GM.HP] = Math.max(1, Math.min(this._total[GM.HPMAX], hp));
        }
        this._actives = this._actives.filter(eff=>{
            eff.remaining -= minutes;
            if(!(eff.remaining <= 0)) {return true;}
            root.fxOff?.(eff.id);
            return false;
        });
        this._setDirty();
        for(let i=0; i<minutes; i++) {this._updateStates(SLEEP_RATE);}
        emit(GM.EVT.PASSTIME, minutes);
    }

    async _turnStart()
    {
        const{bb}=this.ctx;
        dlog(T.NORMAL,bb.id)('turnStart');
        this._updateStates();       // 要在 await 之前：一般模式的回合不等 TURNSTART
        this._starve();
        if(this._states[GM.HP]<=0) {return;}
        await this._processEffs_TurnStart();   
    }

    _turnEnd()
    {
        const{bb}=this.ctx;
        dlog(T.NORMAL,bb.id)('turnEnd');
        this._processEffs_TurnEnd();
    }

    // amount = number or {a,m}
    _heal(amount)
    {
        if(typeof amount!=='number')
        {
            amount = (amount.a??0) + (amount.m??0)*this._total[GM.HPMAX];
        }
        const {root}=this.ctx;
        this._states[GM.HP] = Math.min(this._total[GM.HPMAX], this._states[GM.HP]+amount); 
        root.popup?.(`+${amount}`, '#0f0', '#000');
        // console.log(`${this.name} 回復 ${amount} 點生命`);
    }

    _clearEffs()
    {
        const {root} = this.ctx;
        this._actives.forEach(eff=>root.fxOff?.(eff.id, true));
        this._actives = [];
        this._tmp = [];
        this._states[GM.CTRL] = false;
        this._setDirty();
    }

    _eat(amount)
    {
        if(typeof amount!=='number')
        {
            amount = Math.round((amount.a??0) + (amount.m??0)*100);
        }
        const {send}=this.ctx;
        this._states[GM.HUNGER] = Math.max(0, this._states[GM.HUNGER]+amount); 
        send('msg','_hunger'.lab({who:this.root.label, pct:amount}))
    }

    _drink(amount=-50)
    {
        if(typeof amount!=='number')
        {
            amount = Math.round((amount.a??0) + (amount.m??0)*100);
        }
        const {send}=this.ctx;
        this._states[GM.THIRST] = Math.max(0, this._states[GM.THIRST]+amount);
        send('msg','_thirst'.lab({who:this.root.label, pct:amount}))
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    load(data)
    {
        const d = data?.[_tag];
        if(d?.states) {Object.assign(this._states, d.states);}
        if(d?.actives)
        {
            this._actives = d.actives.map(eff => {
                const legacy = LEGACY_EFFECT_ICONS[eff.id];
                return legacy && eff.icon === legacy[0] ? {...eff, icon:legacy[1]} : eff;
            });
            this._actives.forEach(eff=>this.ctx.root.fxOn?.(eff.id, {skipSpawn:true}));   // 讀檔時狀態本來就在，直接進 idle
        }
    }

    save()
    {
        return {[_tag]:{states:this._states, actives:this._actives}};
    }

    bind(root)
    {
        super.bind(root);

        // 五圍照 role.json 的 level＋ratio 分配；attrs 有寫的欄位直接覆蓋，略過對應公式算出來的值
        const {bb} = this.ctx;
        Object.assign(this.baseStats, innate(bb.meta));

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        // this.addP(root, 'total', {get:this._getTotalStats.bind(this)});
        // this.addP(root, 'actives', {target:this, key:'_actives'});
        // this.addP(root, 'isAlive', {get:()=>this._states[GM.HP]>0});
        this.addRt('total', {get:this._getTotalStats.bind(this)});
        this.addRt('actives');
        this.addBB('actives');
        this.addRt('isAlive', {get:()=>this._states[GM.HP]>0});
        root.addEffs = this._addEffs.bind(this);
        root.detonateDot = this._detonateDot.bind(this);
        root.takeDamage = this._takeDamage.bind(this);
        root.getTotalStats = this._getTotalStats.bind(this);
        root.calcStats = this._calcStats.bind(this);
        root.eat = this._eat.bind(this);
        root.drink = this._drink.bind(this);
        root.heal = this._heal.bind(this);
        root.clearEffs = this._clearEffs.bind(this);
        root.passTime = this._passTime.bind(this);
        this.addRt('starving', {get:this._starving.bind(this)});
        root.setDirty = this._setDirty.bind(this);
        root.equippedWeaponSub = () => equippedWeaponSub(this.ctx.bb.equips);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.TURNSTART, this._turnStart.bind(this) );
        root.on(GM.EVT.TURNEND, this._turnEnd.bind(this) );

        // 計算總屬性；初始 HP 補滿(建構時是用預設 CON 估的，attrs 有給 hpMax 時會對不上)，有存檔的話 load() 會再蓋掉
        this._getTotalStats();
        this._states[GM.HP] = this._total[GM.HPMAX];

    }

    

    
}
