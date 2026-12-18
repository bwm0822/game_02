// 挖的水池的規則（純函式，docs/fishing.md「挖水池」）：水格連通、岸邊形狀、繁殖；格子的 key＝'tx,ty'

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

// 岸邊形狀：哪幾邊是陸地的位元；斜角只在兩邊都是水時才有意義（內轉角）
export const LAND = {N:1, E:2, S:4, W:8, NE:16, SE:32, SW:64, NW:128};
export function maskOf(has, tx, ty)
{
    const land = (dx, dy)=>!has(keyOf(tx+dx, ty+dy));
    const n = land(0, -1), e = land(1, 0), s = land(0, 1), w = land(-1, 0);
    return (n && LAND.N) | (e && LAND.E) | (s && LAND.S) | (w && LAND.W)
         | (!n && !e && land(1, -1) && LAND.NE) | (!s && !e && land(1, 1) && LAND.SE)
         | (!s && !w && land(-1, 1) && LAND.SW) | (!n && !w && land(-1, -1) && LAND.NW);
}

// 格子裡一點 (lx,ly) 離陸地多遠：{d, n}；d<0＝在圓角外面（地面），n＝最近的岸有多朝北（1＝北岸，看得到坑壁）
const R = 11;      // 外轉角的圓角半徑
export function shoreAt(mask, lx, ly, size=32)
{
    const m = (b)=>mask & b;
    const rx = size - lx, ry = size - ly;
    let best = {d:Infinity, n:0};
    const put = (d, n)=>{if(d < best.d) {best = {d, n};}};

    // 外轉角：兩邊都是陸地＝切圓角
    for(const [a, b, x, y, north] of [[LAND.N, LAND.W, lx, ly, 1], [LAND.N, LAND.E, rx, ly, 1], [LAND.S, LAND.W, lx, ry, 0], [LAND.S, LAND.E, rx, ry, 0]])
    {
        if(!m(a) || !m(b) || x >= R || y >= R) {continue;}
        const h = Math.hypot(R-x, R-y);
        return {d:R-h, n:north && h ? (R-y)/h : 0};
    }
    if(m(LAND.N)) {put(ly, 1);}
    if(m(LAND.S)) {put(ry, 0);}
    if(m(LAND.W)) {put(lx, 0);}
    if(m(LAND.E)) {put(rx, 0);}
    for(const [b, x, y, north] of [[LAND.NW, lx, ly, 1], [LAND.NE, rx, ly, 1], [LAND.SW, lx, ry, 0], [LAND.SE, rx, ry, 0]])
    {
        if(!m(b)) {continue;}
        const h = Math.hypot(x, y);
        put(h, north && h ? y/h : 0);
    }
    return best;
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
