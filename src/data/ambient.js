// 室外環境光：依當下時鐘小時決定顏色（0~23 對應 index）；睡覺面板的日夜色帶也照它
export const lutAmbient = [
    0x666666	,// 0x333333    ,
    0x666666	,// 0x333333    ,
    0x666666	,// 0x333333    ,
    0x666666	,// 0x333333	,
    0x666666	,
    0x999999	,
    0xcccccc	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xffffff	,
    0xf0f0f0	,
    0xcccccc	,
    0x999999	,
    0x666666	,
    0x666666	,// 0x333333	,
    0x666666	,// 0x333333	,
    0x666666	,// 0x333333	,
    0x666666	,// 0x333333	,
    0x666666	,// 0x333333	,
    ];

// 那個小時有多亮：0＝最暗、1＝全亮
export function brightness(h)
{
    const v = (c)=>c & 0xff, lo = v(Math.min(...lutAmbient));
    return (v(lutAmbient[h]) - lo) / (0xff - lo);
}
