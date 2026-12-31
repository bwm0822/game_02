// 挖的水池的規則（純函式，docs/fishing.md「挖水池」）：水格連通、岸邊形狀、繁殖；格子的 key＝'tx,ty'
import {LAND} from '../../extensions/waterlayout.mjs'
export {LAND, maskOf} from '../../extensions/waterlayout.mjs'

export const keyOf = (tx, ty)=>`${tx},${ty}`;
const xy = (k)=>k.split(',').map(Number);

// 上下左右相鄰才算同一池；回傳 [[key,…],…]
export function components(keys)
{
    const left = new Set(keys), out = [];
    for(const k of left)
    {
        left.delete(k);
        const comp = [k];
        for(let i=0; i<comp.length; i++)
        {
            const [x, y] = xy(comp[i]);
            for(const n of [keyOf(x+1, y), keyOf(x-1, y), keyOf(x, y+1), keyOf(x, y-1)]) {if(left.delete(n)) {comp.push(n);}}
        }
        out.push(comp);
    }
    return out;
}

// 橋面：{open, cut, dir}——open＝哪幾邊接得到路(陸地或另一格橋)，橋面貼到那一邊，其他邊(水)往內縮；
//  cut＝兩邊都打開、斜角卻是水的角(轉彎、岔路)，要缺一角才接得上旁邊窄一點的橋面；
//  dir＝走的方向 'h'／'v'(木板跟它垂直)，接著橋的方向優先、其次接著陸地的
export function bridgeOf(has, bridged, tx, ty)
{
    const score = (dx, dy)=>{const k = keyOf(tx+dx, ty+dy); return !has(k) ? 1 : bridged(k) ? 2 : 0;};
    const n = score(0, -1), e = score(1, 0), s = score(0, 1), w = score(-1, 0);
    const cut = (a, b, dx, dy)=>a && b && score(dx, dy)===0;
    return {cut:(cut(n, e, 1, -1) && LAND.NE) | (cut(s, e, 1, 1) && LAND.SE) | (cut(s, w, -1, 1) && LAND.SW) | (cut(n, w, -1, -1) && LAND.NW),
            open:(n && LAND.N) | (e && LAND.E) | (s && LAND.S) | (w && LAND.W), dir:e + w >= n + s ? 'h' : 'v'};
}

// 繁殖：同種兩條以上、池子有空位，滿 days(id) 天多一條；條件不成立＝倒數取消，恢復後重新算
//  n＝{id: 幾條}、at＝{id: 這輪倒數從哪個總分鐘開始}，都就地改到 now；回傳生出來的 id（照時間先後）
export function breed(n, cap, at, now, days)
{
    const born = [];
    const total = ()=>Object.values(n).reduce((s, v)=>s+v, 0);
    const check = (t)=>{
        const room = total() < cap;
        for(const id of new Set([...Object.keys(n), ...Object.keys(at)]))
        {
            if(room && n[id] >= 2 && days(id) > 0) {at[id] ??= t;}
            else {delete at[id];}
        }
    };
    check(now);
    while(true)
    {
        let next = null;
        for(const id of Object.keys(at))
        {
            const due = at[id] + days(id)*1440;
            if(due <= now && (!next || due < next.due)) {next = {id, due};}
        }
        if(!next) {return born;}
        n[next.id]++;
        born.push(next.id);
        at[next.id] = next.due;
        check(next.due);
    }
}
