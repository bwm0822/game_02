import {GM, RESIST_MAP} from './setting.js'
import {T,dlog} from '../core/debug.js'
import {luckRate} from './level.js'

// export { computeDamage };

// systems/combat.js
// 傷害型別：'phys' | 'fire' | 'ice' | 'poison' ...
// skill = { power:1.0, element:'phys', kind:'melee'|'ranged'|'magic', flat?:0, ignoreDef?:0 }

function _hitChance(aStats, dStats, skill)
{
    let acc = luckRate(aStats[GM.ACC] + (skill?.dat?.self?.hit??0), aStats[GM.LUK], Infinity); 
    let eva = luckRate(dStats[GM.EVA] + (skill?.dat?.target?.dodge??0), dStats[GM.LUK]);
    return {miss:Math.min(0.99, acc), eva:acc-eva};   // acc封頂99%，永遠留1%失誤空間；acc-eva不封頂，命中加成仍能蓋過閃避
}

function _checkHit(aStats, dStats, skill)
{
    const {miss, eva} = _hitChance(aStats, dStats, skill);
    const rnd = Math.random();
    if(rnd >= miss) {return {amount:0, type:GM.MISS};}
    else if(rnd >= eva) {return {amount:0, type:GM.EVA};}
}

// 命中率 0～0.99(游標顯示用)：只算不擲骰，用 calcStats 不動雙方的屬性快取
export function hitRate(attacker, defender, skill)
{
    const aStats = attacker.calcStats({stage:'atk', skill});
    const dStats = defender.calcStats({attacker:aStats});
    const {miss, eva} = _hitChance(aStats, dStats, skill);
    return Math.max(0, Math.min(miss, eva));
}

export function computeDamage(attacker, defender, skill, {alwaysHit=false}={})
{
    const cond = skill?.type??'attack';
    const aStats = attacker.getTotalStats({stage:'atk', skill:skill});
    const dStats = defender.getTotalStats({attacker:aStats});
    dlog(T.COMBAT)(aStats,dStats)

    // 計算是否命中
    defender.emit(GM.EVT.UNDERATK, attacker.id)
    const ret = !alwaysHit && _checkHit(aStats, dStats, skill);
    if(ret) {return ret;}

    if(skill?.detonate)
    {
        const {id, bonus} = skill.detonate;
        const amount = defender.detonateDot?.(id, bonus ?? 0);
        return amount==null ? {amount:0, type:GM.MISS} : {amount, type:GM.HIT, detonated:true};
    }

    // 計算 effs
    defender.addEffs(aStats.effs, 'target', 'hit', {by:attacker});

    // 計算傷害：技能可能同時包含多種屬性的傷害成分(hits)，每個成分各自算基礎傷害/防禦/抗性後加總，
    // 再對「總傷害」套用一次暴擊/浮動談差(不分屬性各自判定，符合單一攻擊的直覺)
    let type = GM.HIT;
    let damage = 0;
    for(const hit of skill?.hits ?? [{}])  // 沒有 hits 的技能(還沒補戰鬥數值的佔位技能)沿用舊行為：當作一筆預設物理成分
    {
        const dmg = aStats[hit.src??GM.ATK] || 0;  // 基本攻擊
        const elm = hit.elm ?? GM.PHY;             // 攻擊屬性
        const pow = hit.pow ?? 1;                  // 傷害倍率
        const pen = hit.pen ?? 0;                  // 防禦穿透率(penetrate)
        const flat = hit.flat ?? 0;                // 固定傷害

        // 1. 計算基礎傷害
        const baseDamage = dmg * pow + flat;

        // 2. 計算防禦係數
        const effectiveDef = dStats.def * (1 - pen);
        const defFactor = baseDamage / (baseDamage + effectiveDef);

        // 3. 計算實際傷害
        let hitDamage = baseDamage * defFactor;

        // 4. 計算抗性
        const resist = dStats.resists?.[RESIST_MAP[elm]] || 0;
        hitDamage *= 1 - resist;

        damage += hitDamage;
    }

    // 5. 計算暴擊
    if (Math.random() < luckRate(aStats[GM.CRI], aStats[GM.LUK]))
    {
        damage *= aStats[GM.CRD];
        dlog(T.COMBAT)(`💥 ${attacker.name} 暴擊！`);
        type = GM.CRIT;
    }

    // 6. 浮動傷害(0.95 ~ 1.05)
    damage *= 0.95 + Math.random() * 0.1;
    damage = Math.round(Math.max(1, damage))

    attacker.addEffs(aStats.effs, 'self', 'hit', {by:attacker, dmg:damage});

    return {amount:-damage, type:type, attacker:attacker};

}

export function computeHealing(caster, skill) 
{
    const stats = caster.getTotalStats({stage:'cast', skill:skill});
    dlog(T.COMBAT)(stats);

    // 計算 effs
    caster.addEffs(stats.effs, 'self', 'cast', {by:caster});

    // 計算治療量
    let base = stats[skill?.src??GM.INT] || 0;  // 基本治療
    let pow = skill?.pow ?? 1;                  // 治療倍率
    let flat = skill?.flat ?? 0;                // 固定治療
    let amount = base * pow + flat;

    return amount;
}

// export function computeHealing(healer, skill) 
// {
//     const cond = skill?.type??'heal';
//     const stats = healer.getTotalStats({condition:cond, skill:skill});
//     dlog(T.COMBAT)(stats);

//     // 計算治療量
//     let base = stats[skill?.src??GM.INT] || 0;  // 基本治療
//     let pow = skill?.pow ?? 1;                  // 治療倍率
//     let flat = skill?.flat ?? 0;                // 固定治療
//     let amount = base * pow + flat;

//     return amount;
// }






// _calculateDamage(attacker, defender, skill) 
// {
//     // console.log('skill------------------',skill?.dat)
//     const aStats = attacker.getTotalStats();
//     const dStats = defender.getTotalStats(aStats.mTarget);
//     console.log(aStats,dStats)

//     // 計算是否命中
//     let hit = aStats[GM.HIT] + (skill?.dat?.self?.hit??0); 
//     let dodge = dStats[GM.DODGE] + (skill?.dat?.target?.dodge??0);
//     let rnd = Math.random();
//     // console.log('---------------------------------',rnd,hit,hit-dodge)
//     if(rnd >= hit) {return {amount:0, type:GM.MISS};}
//     else if(rnd >= (hit-dodge)) {return {amount:0, type:GM.DODGE};}


//     // 計算 Effect
//     let effs = [...aStats.mTarget.effs,...(skill?.dat?.effects??[])]
//     // console.log('---------------effs',effs)
//     for(const effect of effs)
//     {
//         defender.addEffect(effect,['dot','debuff']);
//     }

//     // for(const effect of aStats.mTarget.effs)
//     // {
//     //     defender.addEffect(effect,['dot','debuff']);
//     // }

//     // for(const effect of skill?.dat?.effects??[])
//     // {
//     //     defender.addEffect(effect,['dot','debuff']);
//     // }

//     // 計算傷害
//     let type = 'normal';
//     let atk = aStats[GM.ATK] || 0;          // 基本攻擊
//     let elm = skill?.dat?.elm ?? GM.PHY;    // 攻擊屬性
//     let mul = skill?.dat?.mul ?? 1;         // 傷害倍率
//     let penetrate = skill?.dat?.pen ?? 0;   // 防禦穿透率

//     // 1. 計算基礎傷害
//     let baseDamage = atk * mul;
//     // 2. 計算防禦係數
//     const effectiveDef = dStats.def * (1 - penetrate);
//     let defFactor = baseDamage / (baseDamage + effectiveDef);
//     // 3. 計算實際傷害
//     let damage = baseDamage * defFactor;
//     // const resist = dStats.resists?.[elm+'_res'] || 0;
//     const resist = dStats.resists?.[RESIST_MAP[elm]] || 0;
//     damage *= 1 - resist;
//     // 4. 計算暴擊
//     if (Math.random() < aStats[GM.CRITR]) 
//     {
//         damage *= aStats[GM.CRITD];
//         console.log(`💥 ${attacker.name} 暴擊！`);
//         type = GM.CRIT;
//     }
//     // 5. 浮動傷害(0.85 ~ 1.05)
//     damage *= 0.95 + Math.random() * 0.1;
//     damage = Math.round(Math.max(1, damage))

//     return {amount:damage, type:type};
// }
