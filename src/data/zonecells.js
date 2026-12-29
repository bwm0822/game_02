// 區域技能(zoneW×zoneH)的格子，相對中心格；遊戲(傷害、瞄準預覽)跟特效工具共用
// 格數為偶數時中心偏向負向那格；round＝只留格子中心落在內切橢圓裡的(5×5 → 直徑 5 的圓，去四角剩 21 格)
export function zoneCells(w=1, h=1, round=false)
{
    const xs = -Math.floor(w/2), ys = -Math.floor(h/2), out = [];
    const cx = xs + (w-1)/2, cy = ys + (h-1)/2;
    for(let x=xs; x<xs+w; x++)
    {
        for(let y=ys; y<ys+h; y++)
        {
            if(round && ((x-cx)/(w/2))**2 + ((y-cy)/(h/2))**2 > 1) {continue;}
            out.push([x, y]);
        }
    }
    return out;
}
