export const LAND = {N:1, E:2, S:4, W:8, NE:16, SE:32, SW:64, NW:128};
const CORNERS = [[LAND.N, LAND.E, LAND.NE], [LAND.S, LAND.E, LAND.SE], [LAND.S, LAND.W, LAND.SW], [LAND.N, LAND.W, LAND.NW]];

export function maskOf(has, tx, ty)
{
    const land = (dx, dy)=>!has(`${tx+dx},${ty+dy}`);
    const n = land(0, -1), e = land(1, 0), s = land(0, 1), w = land(-1, 0);
    return (n && LAND.N) | (e && LAND.E) | (s && LAND.S) | (w && LAND.W)
         | (!(n && e) && land(1, -1) && LAND.NE) | (!(s && e) && land(1, 1) && LAND.SE)
         | (!(s && w) && land(-1, 1) && LAND.SW) | (!(n && w) && land(-1, -1) && LAND.NW);
}

const masks=Array.from({length:256}, (_, i)=>i);
export const WATER_BASE_MASKS = masks
    .filter(m=>CORNERS.every(([a,b,c])=>!(m & c) || !(m & (a|b))));
const extraMasks=masks.filter(m=>!WATER_BASE_MASKS.includes(m)
    &&CORNERS.every(([a,b,c])=>!(m&c)||(m&(a|b))!==(a|b)));
export const WATER_MASKS = [...WATER_BASE_MASKS,...extraMasks];
const span=(start,end)=>Array.from({length:end-start+1},(_,i)=>start+i);
// 47 種原始圖塊保留編號；延伸弧線會跨相鄰水格，補充的接法使用退役素材空位。
const TILE_IDS=[13,...span(128,173),...span(368,431),...span(0,11),...span(14,47),48,63,174,175];
const ids=new Set(TILE_IDS);
export const waterTile = mask=>TILE_IDS[WATER_MASKS.indexOf(mask)];
export const isWaterTile = id=>ids.has(id);

// PNG：同一列依序放水岸成品、岸邊疊圖、魚的游動距離；每格四周留 4px 防止取樣串色。
export const WATER_ART = {size:32, pad:4, cols:8, panels:3};
export function waterFrame(mask)
{
    const i=WATER_MASKS.indexOf(mask), {cols, panels}=WATER_ART;
    return Math.floor(i/cols)*cols*panels+i%cols;
}
