import Com from './com.js'
import DB from '../data/db.js'
import TimeSystem from '../systems/time.js'
const _tag = 'farm';
const ROUND = 24*60;     // 一輪＝種下起每 24 小時(遊戲分鐘)

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : farm
// 功能 : 種植格(usage plot：田／種植箱，docs/farming-plan.md)
//  狀態 {seed, at, grow, water, fert, round}：at＝種下的時間(總分鐘)，第 n 輪＝floor((現在−at)/ROUND)
//  一輪結束時這輪有澆水(water＝這輪)就長一天(grow+1)，沒澆不長、不會死；grow≥種子的 grow.days＝成熟
//  不靠背景管理員：進地圖／時間前進時 _catchUp() 補算到目前這輪
//--------------------------------------------------
const _lab = (id)=>DB.item(id)?.lab || id;
const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);

export class COM_Farm extends Com
{
    get tag() {return _tag;}
    get _g() {return DB.item(this._s?.seed)?.grow;}
    get _ripe() {return !!this._s && this._s.grow >= this._g.days;}
    get _cur() {return Math.floor((_now() - this._s.at) / ROUND);}
    get _wet() {return !!this._s && !this._ripe && this._s.water === this._cur;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _catchUp()
    {
        const s = this._s;
        if(!s) {return;}
        const cur = this._cur;
        if(s.round >= cur) {return;}
        const days = this._g.days;
        for(; s.round < cur; s.round++)
        {
            if(s.water === s.round && s.grow < days) {s.grow++;}
        }
        this._refresh();
    }

    _refresh()
    {
        this.ctx.root.setLook?.(this._wet ? 'wet' : 'dry');
    }

    _count(taker, id) {return taker.queryItem?.(itm=>itm.id===id).reduce((s, itm)=>s+itm.count, 0) ?? 0;}

    // 包包裡的水壺(有 capacity 的道具)；回傳 [有水的那個, 有沒有水壺]
    _bottle(taker)
    {
        const all = taker.queryItem?.(itm=>DB.item(itm.id)?.capacity) ?? [];
        const water = (itm)=>itm.capacity ?? DB.item(itm.id).dft ?? DB.item(itm.id).capacity;
        return [all.find(itm=>water(itm) > 0), all.length > 0, water];
    }

    // 播種：seed＝種子 id，扣 taker 1 個
    _sow(taker, seed)
    {
        const {send} = this.ctx;
        if(this._s || !DB.item(seed)?.grow) {return false;}
        if(this._count(taker, seed) <= 0) {send('msg', '_farm_no_seed'.lab()); return false;}
        taker.consumeItem({id:seed, count:1});
        const at = _now();
        this._s = {seed, at, grow:0, water:-1, fert:false, round:0};
        send('msg', '_farm_sow'.lab({item:_lab(seed)}));
        this._refresh();
        this.ctx.root.save();
        return true;
    }

    // 澆水：用掉一個有水的水壺 1 格
    _water(taker)
    {
        const {send} = this.ctx;
        if(!this._s || this._ripe) {return false;}
        this._catchUp();
        if(this._wet) {send('msg', '_farm_watered'.lab()); return false;}
        const [bottle, hasBottle, water] = this._bottle(taker);
        if(!bottle) {send('msg', (hasBottle ? '_farm_no_water' : '_farm_no_bottle').lab()); return false;}
        bottle.capacity = water(bottle) - 1;
        this._s.water = this._cur;
        send('msg', '_farm_water'.lab());
        this._refresh();
        this.ctx.root.save();
        return true;
    }

    // 施肥：一格一次，扣 taker 1 個 cat_sub fertilizer 的道具
    _fert(taker)
    {
        const {send} = this.ctx;
        if(!this._s || this._ripe || this._s.fert) {return false;}
        const f = taker.findItem?.(itm=>DB.item(itm.id)?.cat_sub?.includes('fertilizer'));
        if(!f) {send('msg', '_farm_no_fert'.lab()); return false;}
        taker.consumeItem({id:f.id, count:1});
        this._s.fert = true;
        send('msg', '_farm_fert'.lab());
        this.ctx.root.save();
        return true;
    }

    // 收成：成熟才收，作物進 taker 包包(滿了掉地上)，格子變空
    _reap(taker)
    {
        const {send, dropItem} = this.ctx;
        this._catchUp();
        if(!this._ripe) {return false;}
        const g = this._g;
        const id = g.out.id;
        const n = (g.out.n ?? 1) + (this._s.fert ? (g.fert ?? 1) : 0);
        const remain = taker.receive?.({id, count:n}) ?? n;
        if(remain > 0) {dropItem?.({id, count:remain});}
        send('msg', '_farm_reap'.lab({item:_lab(id), count:n}));
        this._s = null;
        this._refresh();
        this.ctx.root.save();
        return true;
    }

    // 觀察顯示的狀態(一行一筆)
    _status()
    {
        this._catchUp();
        const s = this._s;
        if(!s) {return ['farm_empty'.lab()];}
        const crop = _lab(this._g.out.id);
        if(this._ripe) {return ['farm_ripe'.lab({crop})];}
        const out = ['farm_grow'.lab({crop, cur:s.grow, max:this._g.days})];
        if(this._wet)
        {
            const left = (s.round + 1) * ROUND - (_now() - s.at);
            out.push('farm_watered'.lab({h:Math.ceil(left / 60)}));
        }
        else {out.push('farm_need_water'.lab());}
        out.push((s.fert ? 'farm_ferted' : 'farm_can_fert').lab());
        return out;
    }

    // 除錯：直接長 n 天(不用澆水)
    _grow(n=1)
    {
        if(!this._s) {return false;}
        this._catchUp();
        this._s.grow = Math.min(this._g.days, this._s.grow + n);
        this._refresh();
        this.ctx.root.save();
        return true;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        this._s = null;
        root.saveLook = false;

        // 時間前進就補算；場景關掉時 Phaser 直接 destroy、不會走 unbind，要自己取消
        const tick = ()=>this._catchUp();
        TimeSystem.register(tick);
        root.scene.events.once('shutdown', ()=>TimeSystem.unregister(tick));

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        this.addRt('farm', {get: ()=>this._s && {...this._s, ripe:this._ripe, wet:this._wet}});
        root.sow = this._sow.bind(this);
        root.water = this._water.bind(this);
        root.fert = this._fert.bind(this);
        root.reap = this._reap.bind(this);
        root.farmStatus = this._status.bind(this);
        root.farmGrow = this._grow.bind(this);
        this._refresh();
    }

    load(data)
    {
        const d = data?.[_tag];
        if(!d || !DB.item(d.seed)?.grow) {return;}     // 種子 id 不見了(mod 拿掉)＝空格
        this._s = {...d};
        this._catchUp();
        this._refresh();
    }

    // 空格也要寫 null：什麼都不回 GameObject.save() 就不存，舊的狀態會留在存檔裡
    save() {return {[_tag]: this._s ? {...this._s} : null};}
}
