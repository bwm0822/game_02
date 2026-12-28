import {GM} from './setting.js'

//--------------------------------------------------
// 重招(ability.json 有 windup 的技能)打哪些格子(docs/combat-architecture.md「重招預告」)：蓄力開始時算一次，之後鎖定不跟目標
//  scope：line 直線 range 格(rush＝自己衝過去)、arc 面前 3 格、area 射程內 w×h、group 自己身體往外擴、leap 跳過去咬目標那一格
//  minRange＝目標離太近不用
//--------------------------------------------------
const cheb = ([ax,ay], [bx,by])=>Math.max(Math.abs(ax-bx), Math.abs(ay-by));

export const tilesOf = (go)=>go.tiles?.() ?? [go.scene.map.worldToTile(go.pos.x, go.pos.y)];

// 兩個身體最近的一對格子 {from, to, gap}，貼著(含斜角)＝1
export function closest(a, b)
{
    let best = null;
    for(const from of tilesOf(a))
        for(const to of tilesOf(b))
        {
            const gap = cheb(from, to), d = Math.hypot(from[0]-to[0], from[1]-to[1]);
            if(!best || gap<best.gap || (gap===best.gap && d<best.d)) {best = {from, to, gap, d};}
        }
    return best;
}

// 用不了＝null；cells＝要打的格子 [[tx,ty],…](line 由近到遠)，aim＝面向哪裡(世界座標)
export function heavyPlan(map, root, target, ab)
{
    const {from, to, gap} = closest(root, target);
    const {scope, range=1, minRange=0} = ab;
    const at = ([x,y])=>map.tileToWorld(x, y);
    const see = (a, b)=>map.los(at(a), at(b), {roles:false});
    const mine = new Set(tilesOf(root).map(String));
    const open = (c)=>!map.isBlocked(...c) && !mine.has(String(c));
    if(gap<1 || gap<minRange || !see(from, to)) {return null;}
    const [dx, dy] = [to[0]-from[0], to[1]-from[1]];

    if(scope===GM.LINE)
    {
        if(gap>range) {return null;}
        const cells = [];
        for(let i=1; i<=range; i++)
        {
            const c = [from[0]+Math.round(dx/gap*i), from[1]+Math.round(dy/gap*i)];
            if(!open(c) || !see(from, c) || (ab.rush && !map.isOpenGround(...c))) {break;}
            cells.push(c);
        }
        return cells.some(c=>cheb(c, to)===0) ? {cells, aim:at(cells.at(-1))} : null;
    }
    if(scope===GM.ARC)
    {
        if(gap>1) {return null;}
        const k = Math.round(Math.atan2(dy, dx)/(Math.PI/4));
        const cells = [k-1, k, k+1].map(i=>[from[0]+Math.round(Math.cos(i*Math.PI/4)), from[1]+Math.round(Math.sin(i*Math.PI/4))]);
        return {cells:cells.filter(open), aim:at(to)};
    }
    if(scope===GM.AREA)
    {
        if(gap>range) {return null;}
        // 中心往自己這邊挪半個範圍，目標站在邊上，走一步就躲得掉
        const {w=1, h=1} = ab, hw = (w-1)/2, hh = (h-1)/2;
        const mid = [to[0]-Math.round(dx/gap)*Math.min(hw, gap-1), to[1]-Math.round(dy/gap)*Math.min(hh, gap-1)];
        const cells = [];
        for(let y=mid[1]-hh; y<=mid[1]+hh; y++) {for(let x=mid[0]-hw; x<=mid[0]+hw; x++) {if(open([x,y]) && see(mid, [x,y])) {cells.push([x,y]);}}}
        return {cells, aim:at(mid)};
    }
    if(scope===GM.GROUP)
    {
        const {w=3, h=3} = ab, hw = (w-1)/2, hh = (h-1)/2, {x0,y0,x1,y1} = root.footprint();
        const cells = [];
        for(let y=y0-hh; y<=y1+hh; y++)
            for(let x=x0-hw; x<=x1+hw; x++)
            {
                const near = [Math.min(x1, Math.max(x0, x)), Math.min(y1, Math.max(y0, y))];
                if(open([x,y]) && see(near, [x,y])) {cells.push([x,y]);}
            }
        return cells.some(c=>cheb(c, to)===0) ? {cells, aim:at(to)} : null;
    }
    if(scope===GM.LEAP)
    {
        return gap<=range+1 && leapTo(map, root, to, range) ? {cells:[to], aim:at(to)} : null;
    }
    return null;
}

// 範圍裡的所有角色(不分敵我，不含自己)
export function heavyVictims(map, root, cells)
{
    const hit = new Set(cells.map(String));
    return root.scene.roles.filter(r=>r!==root && r.isAlive && tilesOf(r).some(c=>hit.has(String(c))));
}

// 衝刺停在哪：第一個有人(或站不上去)的格子前面；一步都動不了＝原地
export function rushTo(map, root, cells)
{
    let at = map.getPt(root.pos);
    for(const c of cells)
    {
        const p = map.tileToWorld(...c);
        if(!map.isStandable(p, root.bb.tile) || !map.canStep(at, p, root.bb.tile)) {break;}
        at = p;
    }
    return at;
}

// 撲到 cell 旁邊：整個身體站得下、最多跳 range 格、不隔牆，取離自己最近的；跳不到＝null
export function leapTo(map, root, cell, range)
{
    const tile = root.bb.tile, me = map.getPt(root.pos), [mx,my] = map.worldToTile(me.x, me.y);
    root.removeWeight?.();
    const ok = map.ringEps({x0:cell[0], y0:cell[1], x1:cell[0], y1:cell[1]}, tile, {diag:true})
        .filter(c=>cheb(c, [mx,my])<=range && map.isStandable(map.tileToWorld(...c), tile) && map.los(me, map.tileToWorld(...c), {roles:false}))
        .sort((a,b)=>Math.hypot(a[0]-mx, a[1]-my) - Math.hypot(b[0]-mx, b[1]-my));
    root.addWeight?.();
    return ok.length ? map.tileToWorld(...ok[0]) : null;
}
