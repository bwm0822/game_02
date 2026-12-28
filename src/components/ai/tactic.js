import {GM} from '../../core/setting.js'
import {closest} from '../../core/heavy.js'

//--------------------------------------------------
// 走位(role.json 的 tactic)：只決定打架時站哪裡，要不要打看 style。BehAttack 每回合出手前先問 before()，打不到要靠近時問 chase()
//  charge 直走(預設)、flank 繞側面背後、kite 保持 3～5 格、back 躲最後面、guard 擋在遠程同伴前面、pack 分散包圍、slow 兩回合走 1 格
//--------------------------------------------------
const KEEP = {kite:3, back:4};      // 保持距離的：離玩家至少幾格
const MAX = 5;                      // 最遠幾格(弓跟火球的射程)
const DETOUR = 4;                   // 繞背後最多多走幾步
const ROAM = 4;                     // 繞背後、包圍：已經貼到玩家時，最多再繞幾回合才出手
const LEASH = 3;                    // guard：玩家進到自己或同伴幾格內就上去打

const ok = (path)=>path?.state===GM.PATH.OK;

export const keepsAway = (bb)=>bb.meta.tactic in KEEP;

function pathTo(root, eps)
{
    root.removeWeight?.();
    const path = eps.length ? root.getPath(root.pos, eps) : null;
    root.addWeight?.();
    return ok(path) ? path : null;
}

// 往後退一步：離玩家更遠、還看得到玩家的優先，角落分數低；退不了＝false
async function backOff({root, bb, scene}, t)
{
    const map = scene.map, tile = bb.tile, me = root.pos, [mx,my] = map.worldToTile(me.x, me.y), p = t.pos;
    const far = (a)=>Math.hypot(a.x-p.x, a.y-p.y)/GM.TILE_W;
    let best = null;
    root.removeWeight?.();
    for(let dy=-1; dy<=1; dy++)
        for(let dx=-1; dx<=1; dx++)
        {
            const at = map.tileToWorld(mx+dx, my+dy);
            if((!dx && !dy) || far(at)<=far(me)+0.1 || !map.isStandable(at, tile) || !map.canStep(me, at, tile)) {continue;}
            const room = [[1,0],[-1,0],[0,1],[0,-1]].filter(([x,y])=>map.isStandable(map.tileToWorld(mx+dx+x, my+dy+y), tile)).length;
            const score = far(at) + room*0.2 + (map.los(at, p, {roles:false}) ? 1 : 0);
            if(!best || score>best.score) {best = {at, score};}
        }
    root.addWeight?.();
    if(!best) {return false;}
    root.clearPath?.();
    await root.stepTo?.(best.at);
    return true;
}

// 出手之前：這回合拿來走位了＝true
export async function before(ctx, t)
{
    const {root, bb} = ctx, {tactic} = bb.meta, min = KEEP[tactic];
    const {gap} = closest(root, t);
    if(tactic==='flank' || tactic==='pack') {return circle(ctx, t, gap);}
    if(!min) {return false;}
    // 不能一直退：退一步之後那回合一定出手，玩家才追得到
    if(gap>=min || bb.backedOff) {bb.backedOff = false; return false;}
    bb.backedOff = await backOff(ctx, t);
    return bb.backedOff;
}

// 要保護的同伴：同一夥、活著、保持距離的，離自己最近那個
function ward({root, bb, scene})
{
    if(bb.meta.tactic!=='guard') {return null;}
    return scene.roles.filter(r=>r!==root && r.isAlive && r.clan===root.clan && r.bb?.meta && keepsAway(r.bb))
        .map(r=>({r, d:closest(root, r).gap})).filter(o=>o.d<=8).sort((a,b)=>a.d-b.d)[0]?.r ?? null;
}

// 已經貼到玩家，但還在正面(flank)或跟同伴擠在一起(pack)：先繞過去再打。走遠了才重新算次數，不會一直繞
async function circle(ctx, t, gap)
{
    const {root, bb} = ctx;
    if(gap>2) {bb.roam = ROAM; return false;}
    if(!bb.roam || !root.inAttackRange?.(t)) {return false;}
    const path = bb.meta.tactic==='pack' ? surround(ctx, t) : sideOf(ctx, t, root.pos)>0 ? flank(ctx, t) : null;
    if(!path?.pts.length) {bb.roam = 0; return false;}
    bb.roam--;
    root.setPath?.(path);
    await root.move?.();
    return true;
}

// p 在 t 的哪一邊：<0＝背後、0＝上下、>0＝正面
function sideOf({scene}, t, p)
{
    const f = t.faceDir?.() || 1, {x0, x1} = t.footprint(), [x] = scene.map.worldToTile(p.x, p.y);
    return x<x0 ? -f : x>x1 ? f : 0;
}

// 玩家背後→側面→隨便，繞太遠就算了；背後＝面向的反方向那一欄
function flank(ctx, t)
{
    const {root} = ctx, eps = t.getPts(root);
    const side = (p)=>sideOf(ctx, t, p);
    const direct = pathTo(root, eps);
    if(!direct) {return null;}
    for(const want of [-1, 0])
    {
        const path = pathTo(root, eps.filter(p=>side(p)===want));
        if(path && path.pts.length<=direct.pts.length+DETOUR) {return path;}
    }
    return direct;
}

// 目標四周還空著的位置，離其他同伴越遠越好，走太遠的扣分；沒空位、現在這裡最好＝null
function surround({root, bb, scene}, t)
{
    const map = scene.map, p = t.pos, me = root.pos;
    const angle = (a)=>Math.atan2(a.y-p.y, a.x-p.x);
    const mid = (r)=>{const b = r.gridBB; return {x:b.x, y:b.y};};
    const mates = scene.roles.filter(r=>r!==root && r.isAlive && r.clan===root.clan && closest(r, t).gap<=2).map(r=>angle(mid(r)));
    const off = {x:mid(root).x-root.x, y:mid(root).y-root.y};      // 錨點→身體中心
    root.removeWeight?.();
    const slots = map.ringEps(t.footprint(), bb.tile, {diag:true}).map(c=>map.tileToWorld(...c)).filter(a=>map.isStandable(a, bb.tile));
    root.addWeight?.();
    const cost = (a)=>{
        const ang = angle({x:a.x+off.x, y:a.y+off.y});
        const crowd = mates.reduce((s,m)=>s + Math.max(0, 1 - Math.abs(Phaser.Math.Angle.Wrap(m-ang))/(Math.PI/2)), 0);
        return Math.max(Math.abs(a.x-me.x)/GM.TILE_W, Math.abs(a.y-me.y)/GM.TILE_H) + crowd*4;
    };
    const [mx,my] = map.worldToTile(me.x, me.y);
    for(const a of slots.sort((a,b)=>cost(a)-cost(b)).slice(0, 4))
    {
        const [x,y] = map.worldToTile(a.x, a.y);
        if(x===mx && y===my) {return null;}
        const path = pathTo(root, [a]);
        if(path) {return path;}
    }
    return null;
}

// 要靠近目標：{path}＝照這條走、{wait:true}＝這回合站著、null＝照一般的直走
export function chase(ctx, t)
{
    const {root, bb, scene} = ctx, {gap} = closest(root, t);
    switch(bb.meta.tactic)
    {
        case 'slow':
            bb.rested = !bb.rested;
            return bb.rested ? null : {wait:true};
        case 'kite':
        case 'back':
            return gap<=MAX && root.canSee?.(t) ? {wait:true} : null;
        case 'flank':
        {
            const path = flank(ctx, t);
            return path && {path};
        }
        case 'pack':
        {
            const path = surround(ctx, t);
            return path && {path};
        }
        case 'guard':
        {
            const w = ward(ctx);
            if(!w || gap<=LEASH || closest(w, t).gap<=LEASH) {return null;}
            // 站在同伴往玩家方向 2 格的地方等
            const map = scene.map, a = w.pos, b = t.pos, d = Math.hypot(b.x-a.x, b.y-a.y) || 1;
            const post = map.getPt({x:a.x+(b.x-a.x)/d*2*GM.TILE_W, y:a.y+(b.y-a.y)/d*2*GM.TILE_H});
            const me = map.getPt(root.pos);
            if(Math.max(Math.abs(me.x-post.x)/GM.TILE_W, Math.abs(me.y-post.y)/GM.TILE_H)<=1) {return {wait:true};}
            const path = pathTo(root, [post]);
            return path && {path};
        }
    }
    return null;
}
