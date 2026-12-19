// 河的流向（純函式，docs/fishing.md「水流動」）：選一邊當出口，解出每格的水往哪裡流，再跟四周抹平
import {keyOf} from './pooldata.js'

// flow 的值 → 往哪邊流出去
export const FLOW = {n:[0, -1], e:[1, 0], s:[0, 1], w:[-1, 0]};
const SIDES = Object.values(FLOW);
const SMOOTH = 2;
const xy = (k)=>k.split(',').map(Number);

// 出口：貼著地圖那一邊的水格，都沒有＝最靠那一邊的一排；要用這條河原本的全部格子算（含被填掉的），不然截斷的上游會自己變出新出口
export function flowExits(keys, flow, w, h)
{
    const dir = FLOW[flow];
    if(!dir || !keys.length) {return [];}
    const at = (k)=>{const [x, y] = xy(k); return x*dir[0] + y*dir[1];};
    const edge = {n:0, w:0, e:w-1, s:h-1}[flow];
    const top = keys.reduce((m, k)=>Math.max(m, at(k)), -Infinity);
    const border = keys.filter(k=>at(k)===edge);
    return border.length ? border : keys.filter(k=>at(k)===top);
}

// keys＝現在所有的水格（只沿著水走）；回傳 {key: [x, y]} 單位向量，流不到出口的格子沒有＝靜水
//  當成每格都下一點雨、只能從出口排出去：解每格的水位（岸邊不透水），水往低的鄰格流＝寬河直直走、轉彎順著彎、死巷流出來
//  （只數離出口幾格的話，寬河的直段會斜斜撞上內側的岸）
export function flowField(keys, exits, flow)
{
    const water = new Set(keys), idx = new Map(), list = exits.filter(k=>water.has(k));
    list.forEach((k, i)=>idx.set(k, i));
    const pins = list.length;      // 前 pins 格＝出口，水位固定 0
    for(let i=0; i<list.length; i++)
    {
        const [x, y] = xy(list[i]);
        for(const [dx, dy] of SIDES)
        {
            const n = keyOf(x+dx, y+dy);
            if(water.has(n) && !idx.has(n)) {idx.set(n, list.length); list.push(n);}
        }
    }
    const near = list.map(k=>{const [x, y] = xy(k); return SIDES.map(([dx, dy])=>idx.get(keyOf(x+dx, y+dy)) ?? -1);});
    const p = levels(near, pins);
    const unit = ([x, y])=>{const l = Math.hypot(x, y); return l > 1e-6 ? [x/l, y/l] : null;};
    const down = near.map((ns, i)=>{
        const v = [0, 0];
        ns.forEach((n, j)=>{if(n >= 0) {v[0] += (p[i]-p[n])*SIDES[j][0]; v[1] += (p[i]-p[n])*SIDES[j][1];}});
        return unit(v) ?? FLOW[flow];
    });
    let out = down;
    for(let r=0; r<SMOOTH; r++)
    {
        out = out.map((v, i)=>{
            const sum = [v[0]*2, v[1]*2];
            near[i].forEach(n=>{if(n >= 0) {sum[0] += out[n][0]; sum[1] += out[n][1];}});
            return unit(sum) ?? down[i];
        });
    }
    return Object.fromEntries(list.map((k, i)=>[k, out[i]]));
}

// 共軛梯度法解水位：每格 Σ(自己－鄰格)＝1
function levels(near, pins)
{
    const n = near.length, x = new Float64Array(n), r = new Float64Array(n), d = new Float64Array(n), q = new Float64Array(n);
    let rr = 0;
    for(let i=pins; i<n; i++) {r[i] = d[i] = 1; rr++;}
    const stop = rr*1e-8;
    for(let it=0; it<n*2 && rr>stop; it++)
    {
        let dq = 0;
        for(let i=pins; i<n; i++)
        {
            let s = 0;
            for(const k of near[i]) {if(k >= 0) {s += d[i] - d[k];}}
            q[i] = s;
            dq += d[i]*s;
        }
        const a = rr/dq;
        let next = 0;
        for(let i=pins; i<n; i++) {x[i] += a*d[i]; r[i] -= a*q[i]; next += r[i]*r[i];}
        for(let i=pins; i<n; i++) {d[i] = r[i] + next/rr*d[i];}
        rr = next;
    }
    return x;
}
