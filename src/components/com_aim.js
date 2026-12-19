import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'aim';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : aim
// 功能 : 點一個位置(拋竿瞄準，docs/fishing.md)：bb.sta=AIM 期間畫範圍圓＋落點，點範圍內 valid 的點＝pick，右鍵／Esc＝cancel
//  opt：range(格，從自己的中心量)、valid(pt)、pick(pt)、cancel()；等待輸入時回合不走(同技能瞄準)
//--------------------------------------------------
const OK = 0xffffff, NG = 0xff5050;

export class COM_Aim extends Com
{
    get tag() {return _tag;}
    get scene() {return this._root.scene;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    get _r() {return (this._opt?.range ?? 1) * GM.TILE_W;}

    _start(opt)
    {
        const {root,bb} = this.ctx;
        if(this._opt) {this._cancel();}
        root.wake?.();
        this._opt = opt;
        bb.sta = GM.ST.AIM;
        this._g = this.scene.add.graphics().setDepth(Infinity);
        this._draw(null);
    }

    _inRange(pt)
    {
        const {root} = this.ctx;
        return Math.hypot(pt.x - root.pos.x, pt.y - root.pos.y) <= this._r;
    }

    _ok(pt) {return !!this._opt && this._inRange(pt) && (this._opt.valid?.(pt) ?? true);}

    _draw(pt)
    {
        const {root} = this.ctx;
        const g = this._g.clear();
        g.fillStyle(OK, 0.06).fillCircle(root.pos.x, root.pos.y, this._r);
        g.lineStyle(2, OK, 0.5).strokeCircle(root.pos.x, root.pos.y, this._r);
        if(!pt) {return;}
        const c = this._ok(pt) ? OK : NG;
        g.lineStyle(2, c, 0.9).strokeCircle(pt.x, pt.y, 6);
        g.lineBetween(pt.x - 10, pt.y, pt.x - 4, pt.y).lineBetween(pt.x + 4, pt.y, pt.x + 10, pt.y);
    }

    _hover(pt)
    {
        if(!this._opt) {return false;}
        this._draw(pt);
        return this._ok(pt);
    }

    _end()
    {
        const {bb} = this.ctx;
        const opt = this._opt;
        this._opt = null;
        this._g?.destroy();
        this._g = null;
        if(bb.sta === GM.ST.AIM) {bb.sta = GM.ST.IDLE;}
        return opt;
    }

    _pick(pt)
    {
        if(!this._ok(pt)) {return false;}
        this._end().pick?.(pt);
        return true;
    }

    _cancel() {if(this._opt) {this._end().cancel?.();}}

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.aim = this._start.bind(this);
        root.aimHover = this._hover.bind(this);
        root.aimPick = this._pick.bind(this);
        root.aimCancel = this._cancel.bind(this);
        root.aimInRange = (pt)=>!!this._opt && this._inRange(pt);
    }
}
