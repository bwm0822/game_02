// 等級、五圍、經驗、幸運的公式（純函式，遊戲／角色編輯器共用；docs/combat-architecture.md §1b）
export const BASE = ['str', 'dex', 'con', 'int', 'luk'];
export const LEVEL_MAX = 10;
export const PTS_PER_LEVEL = 2;
export const RESPEC_COST = 50;      // 重置配點：每點幾金幣
const PTS_BASE = 25;                // 1 級的五圍總點數
const EXP_STEP = 50;                // 升下一級要 目前等級 × EXP_STEP
const EXP_KILL = 10;                // 打死敵人得 敵人等級 × EXP_KILL
const LUK_STEP = 0.03;              // 幸運每差 1 點，成功率乘 ±3%
const LUK_MID = 5;
const EXP_KINDS = ['rogue', 'monster', 'animal', 'boss'];   // 打死會給經驗的 role.json kind

export const levelPts = (level)=>PTS_BASE + PTS_PER_LEVEL * (level - 1);

// 五圍照 ratio 比例分配等級的總點數；餘數給小數部分最大的(同大照 BASE 順序)，總和一定剛好
export function allot(level=1, ratio=null)
{
    const total = levelPts(level);
    const w = BASE.map(k=>Math.max(0, ratio?.[k] ?? (ratio ? 0 : 1)));
    const sum = w.reduce((a, b)=>a + b, 0) || 1;
    const raw = w.map(v=>v * total / sum);
    const out = raw.map(Math.floor);
    const order = raw.map((v, i)=>[v - out[i], i]).sort((a, b)=>b[0] - a[0] || a[1] - b[1]);
    const left = total - out.reduce((a, b)=>a + b, 0);
    for(let i=0; i<left; i++) {out[order[i % order.length][1]]++;}
    return Object.fromEntries(BASE.map((k, i)=>[k, out[i]]));
}

// 角色資料(role.json)的天生屬性：level＋ratio 分出來的五圍，attrs 寫的直接蓋掉。沒寫 ratio＝玩家／村民，不管等級都平均
export const innate = (meta)=>({...allot(meta?.level ?? 1, meta?.ratio), ...meta?.attrs});

export const expNext = (level)=>level >= LEVEL_MAX ? Infinity : level * EXP_STEP;

export const expKill = (meta)=>EXP_KINDS.includes(meta?.kind) ? (meta.level ?? 1) * EXP_KILL : 0;

// {level, exp} 加上 n 點經驗；滿級之後不再累積
export function addExp({level, exp}, n)
{
    exp += n;
    while(exp >= expNext(level)) {exp -= expNext(level); level++;}
    return {level, exp: level >= LEVEL_MAX ? 0 : exp};
}

// 機率照擲骰那一方的幸運修正：× (1 + 3% × (幸運 − 5))，不超過 max；p、max 同單位(0～1 或 百分比)都可以
export const luckRate = (p, luk=LUK_MID, max=0.95)=>Math.min(max, Math.max(0, p * (1 + LUK_STEP * (luk - LUK_MID))));
