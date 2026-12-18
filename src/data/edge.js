// 地圖邊界出口的座標換算（純函式，docs/map-seamless-transition.md）：遊戲 GameScene、scripts/maps.js、地圖分頁共用；maps＝main.world 的 maps
export const DIRS = ['t', 'b', 'l', 'r'];

const overlapX = (a, b)=>a.x<b.x+b.width && a.x+a.width>b.x;
const overlapY = (a, b)=>a.y<b.y+b.height && a.y+a.height>b.y;

// cur 在 dir 那一側相接的鄰圖
export function adjacentMap(maps, cur, dir)
{
    return maps.find(m=>{
        if(m===cur) {return false;}
        switch(dir)
        {
            case 'b': return m.y===cur.y+cur.height && overlapX(m, cur);
            case 't': return m.y+m.height===cur.y && overlapX(m, cur);
            case 'r': return m.x===cur.x+cur.width && overlapY(m, cur);
            case 'l': return m.x+m.width===cur.x && overlapY(m, cur);
        }
    });
}

// 某一側邊界上的格子 [[tx,ty],…]
export function edgeTiles(dir, cols, rows)
{
    return dir==='t' || dir==='b' ? Array.from({length:cols}, (_, tx)=>[tx, dir==='t' ? 0 : rows-1])
                                  : Array.from({length:rows}, (_, ty)=>[dir==='l' ? 0 : cols-1, ty]);
}

// 從 cur 的邊界格 (tx,ty) 出去落在鄰圖哪一格：跨越邊界的那一軸落在鄰圖邊界「內側一格」，避免一過去又站在邊界上；平行邊界的那一軸依世界座標換算
export function landing(cur, next, dir, tx, ty, tw=32, th=32)
{
    if(dir==='b' || dir==='t') {return [tx + (cur.x-next.x)/tw, dir==='b' ? 1 : next.height/th-2];}
    return [dir==='r' ? 1 : next.width/tw-2, ty + (cur.y-next.y)/th];
}
