// 區域技能(zoneW×zoneH)的格子，相對中心格；遊戲(傷害、瞄準預覽)跟特效工具共用
// 格數為偶數時中心偏向負向那格
export function zoneCells(w=1, h=1)
{
    const xs = -Math.floor(w/2), ys = -Math.floor(h/2), out = [];
    for(let x=xs; x<xs+w; x++)
    {
        for(let y=ys; y<ys+h; y++) {out.push([x, y]);}
    }
    return out;
}
