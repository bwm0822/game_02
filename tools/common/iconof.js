// icon 圖：來源順時針轉 a 度 → 裁到不透明範圍（alpha < t 不算）→ 等比縮到長邊＝框×fill% → 置中放進 size×size（給 w／h 就是長方形）
// 紙娃娃（icon 模式、自動模式武器 -icon）跟道具分頁的「生成…」共用
import * as PX from '../paperdoll/pixels.js';

export const ICON_DEF = {size: 100, a: 45, fill: 90};

// fill 可以超過 100，超出框的部分裁掉；沒有不透明的像素回傳 null
export function iconOf(c, {size, w = size, h = size, a, fill}, t = 16)
{
    // cos(90°) 不是剛好 0，不扣一點會多出一格、整張圖偏半格糊掉
    const r = a * Math.PI / 180, cs = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)), dim = (v) => Math.ceil(v - 1e-6);
    const rot = PX.newCanvas(dim(c.width * cs + c.height * sn), dim(c.width * sn + c.height * cs));
    const g = rot.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.translate(rot.width / 2, rot.height / 2);
    g.rotate(r);
    g.drawImage(c, -c.width / 2, -c.height / 2);
    const b = PX.opaqueBounds(rot, t);
    if (!b) return null;
    const k = fill / 100 * Math.min(w / b.w, h / b.h);
    const fit = PX.xform(rot, {sx: b.x, sy: b.y, sw: b.w, sh: b.h, w: Math.max(1, Math.round(b.w * k)), h: Math.max(1, Math.round(b.h * k))});
    const out = PX.newCanvas(w, h);
    out.getContext('2d').drawImage(fit, Math.floor((w - fit.width) / 2), Math.floor((h - fit.height) / 2));
    return out;
}
