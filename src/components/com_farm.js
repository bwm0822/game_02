import Com from './com.js'
import DB from '../data/db.js'
import TimeSystem from '../systems/time.js'
import {GM} from '../core/setting.js'
const _tag = 'farm';
const ROUND = 24*60;     // 一輪＝種下起每 24 小時(遊戲分鐘)
const CAN = 'watering';         // 澆水器的 cat_sub
// 各動作的動畫(anim.json，粒子是它的 fx、聲音是它的 sfx)；不寫在 item.json 的 anim，那個會變成裝備時的普攻動畫
const POUR_ANIM = 'pour', SOW_ANIM = 'sow', FERT_ANIM = 'fert', REAP_ANIM = 'reap';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : farm
// 功能 : 種植格(usage plot＝田／planter＝種植箱，docs/farming.md)
//  狀態 {seed, at, grow, water, fert, round}：at＝種下的時間(總分鐘)，第 n 輪＝floor((現在−at)/ROUND)
//  一輪結束時這輪有澆水(water＝這輪)就長一天(grow+1)，沒澆不長、不會死；grow≥種子的 grow.days＝成熟
//  不靠背景管理員：進地圖／時間前進時 _catchUp() 補算到目前這輪
//  動作：空＝sow(開包包選種子)、成熟＝reap、這輪沒澆＝water、沒施肥＝fert；左鍵＝收成＞播種＞澆水＞觀察(不會誤施肥)
//  外觀：土 look dry／wet(prefab 沒有寫 wet 的零件＝png 染暗頂替)；作物＝種子 grow.img 照進度挑一張，
//  疊在 prefab 最上面(root.putUnder)，底邊在 prefab 的 cropY
//--------------------------------------------------
const WET_TINT = 0x9c8c7c;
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
        const {root} = this.ctx;
        const wet = this._wet;
        root.setLook?.(wet ? 'wet' : 'dry');
        if(!this._pf.parts?.some(p=>p.look === 'wet'))
        {
            root.partsWhere?.(()=>true).forEach(h=>h.list[0]?.[wet ? 'setTint' : 'clearTint'](WET_TINT));
        }
        root._defAct = this._ripe ? GM.REAP : !this._s ? GM.SOW : !this._wet ? GM.WATER : GM.OBSERVE;
        this._showCrop();
    }

    // 作物圖：最後一張＝成熟，前面的照 grow/days 平均分
    _cropImg()
    {
        if(!this._s) {return null;}
        const imgs = this._g.img ?? [];
        if(!imgs.length) {return null;}
        if(this._ripe) {return imgs[imgs.length - 1];}
        return imgs[Math.min(imgs.length - 2, Math.floor(this._s.grow * (imgs.length - 1) / this._g.days))];
    }

    _showCrop()
    {
        const {root} = this.ctx;
        const img = this._cropImg();
        if(img === this._cropKey) {return;}
        this._cropKey = img;
        if(this._crop) {root.unputUnder?.(this._crop); this._crop.destroy(); this._crop = null;}
        if(!img) {return;}
        const [key, frame] = img.split(':');
        if(!root.scene.textures.exists(key)) {return;}
        this._crop = root.scene.add.image(0, this._pf.cropY ?? -8, key, frame).setOrigin(0.5, 1).setPipeline('Light2D');
        root.putUnder?.(this._crop);
    }

    // 做完一個動作：換外觀／左鍵動作、存檔、包包畫面更新(扣了種子／水／肥料)
    _done()
    {
        this._refresh();
        this.ctx.root.save();
        this.ctx.send(GM.EVT.REFRESH);
    }

    // 走過去之後(com_cmd 的 _interact)：播種開包包選種子，其他直接做
    _onSow() {this.ctx.send('sow', this.ctx.root);}

    _count(taker, id) {return taker.queryItem?.(itm=>itm.id===id).reduce((s, itm)=>s+itm.count, 0) ?? 0;}

    // 手上＋包包裡的澆水器(cat_sub watering)，手上的先用；回傳 [有水的那個, 有沒有澆水器, 剩幾格, 在不在手上]
    _can(taker)
    {
        const is = (itm)=>DB.item(itm.id)?.cat_sub?.includes(CAN);
        const water = (itm)=>itm.capacity ?? DB.item(itm.id).dft ?? DB.item(itm.id).capacity;
        const eq = taker.queryEquip?.(is) ?? [];
        const all = [...eq, ...(taker.queryItem?.(is) ?? [])];
        const can = all.find(itm=>water(itm) > 0);
        return [can, all.length > 0, water, eq.includes(can)];
    }

    // 拿著 id(inHand＝本來就在手上，不然暫拿；null＝空手)面向這格播 anim，hit 那一刻做 apply()(回傳成不成功)，手收回來才放下；
    // hit 前被打斷＝不做，播不了動畫(沒有手腕、沒這個動畫)＝直接做。期間 sta＝ACTION：點畫面、下指令都不理
    async _use(taker, id, anim, apply, {inHand=false}={})
    {
        const bb = taker.bb, pos = this.ctx.root.pos;
        if(bb.sta === GM.ST.ACTION) {return false;}
        const sta = bb.sta;
        bb.sta = GM.ST.ACTION;
        const putDown = inHand ? null : taker.hold?.(id);
        try
        {
            taker.face?.(pos);
            const can = !!(taker.anim_play && taker.view?.wrist && DB.anim(anim));
            if(can && !await taker.anim_play(anim, pos)) {return false;}
            const ok = !!this.ctx.root.scene && apply();
            if(can) {await taker.anim_done?.();}
            return ok;
        }
        finally
        {
            putDown?.();
            if(bb.sta === GM.ST.ACTION) {bb.sta = sta;}
        }
    }

    // 播種：seed＝種子 id，拿著種子袋抖一抖，扣 taker 1 個
    async _sow(taker, seed)
    {
        const {send} = this.ctx;
        if(this._s || !DB.item(seed)?.grow) {return false;}
        if(this._count(taker, seed) <= 0) {send('msg', '_farm_no_seed'.lab()); return false;}
        return this._use(taker, seed, SOW_ANIM, ()=>{
            if(this._s || this._count(taker, seed) <= 0) {return false;}
            taker.consumeItem({id:seed, count:1});
            this._s = {seed, at:_now(), grow:0, water:-1, fert:false, round:0};
            send('msg', '_farm_sow'.lab({item:_lab(seed)}));
            this._done();
            return true;
        });
    }

    // 澆水：拿出有水的澆水器(包包的暫拿到手上)倒一下，扣 1 格
    async _water(taker)
    {
        const {send} = this.ctx;
        if(!this._s || this._ripe) {return false;}
        this._catchUp();
        if(this._wet) {send('msg', '_farm_watered'.lab()); return false;}
        const [can, hasCan, water, inHand] = this._can(taker);
        if(!can) {send('msg', (hasCan ? '_farm_no_water' : '_farm_no_bottle').lab()); return false;}
        return this._use(taker, can.id, POUR_ANIM, ()=>{
            if(!this._s || this._ripe || this._wet || water(can) <= 0) {return false;}
            can.capacity = water(can) - 1;
            this._s.water = this._cur;
            send('msg', '_farm_water'.lab());
            this._done();
            return true;
        }, {inHand});
    }

    // 施肥：一格一次，拿著肥料撒過去，扣 taker 1 個 cat_sub fertilizer 的道具
    async _fert(taker)
    {
        const {send} = this.ctx;
        if(!this._s || this._ripe || this._s.fert) {return false;}
        const f = taker.findItem?.(itm=>DB.item(itm.id)?.cat_sub?.includes('fertilizer'));
        if(!f) {send('msg', '_farm_no_fert'.lab()); return false;}
        return this._use(taker, f.id, FERT_ANIM, ()=>{
            if(!this._s || this._ripe || this._s.fert || this._count(taker, f.id) <= 0) {return false;}
            taker.consumeItem({id:f.id, count:1});
            this._s.fert = true;
            send('msg', '_farm_fert'.lab());
            this._done();
            return true;
        });
    }

    // 收成：成熟才收，空手拔起來，作物進 taker 包包(滿了掉地上)，格子變空
    async _reap(taker)
    {
        this._catchUp();
        if(!this._ripe) {return false;}
        return this._use(taker, null, REAP_ANIM, ()=>this._ripe && this._pick(taker));
    }

    _pick(taker)
    {
        const {send, dropItem} = this.ctx;
        const g = this._g;
        const id = g.out.id;
        const n = (g.out.n ?? 1) + (this._s.fert ? (g.fert ?? 1) : 0);
        const remain = taker.receive?.({id, count:n}) ?? n;
        if(remain > 0) {dropItem?.({id, count:remain});}
        send('msg', '_farm_reap'.lab({item:_lab(id), count:n}));
        this._s = null;
        this._done();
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
        this._done();
        return true;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        this._s = null;
        this._pf = DB.prefab(this.ctx.bb.prefab) ?? {};
        root.saveLook = false;
        root.canPickup = ()=>!this._s;      // 種植箱：有作物撿不起來(COM_Pickable 看它)

        // 時間前進就補算；場景關掉時 Phaser 直接 destroy、不會走 unbind，要自己取消
        const tick = ()=>this._catchUp();
        TimeSystem.register(tick);
        root.scene.events.once('shutdown', ()=>TimeSystem.unregister(tick));

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        // 1.提供 [外部操作的指令]：照狀態出現
        const act = (key, on)=>root._setAct(key, ()=>on() ? GM.EN : GM.HIDE);
        act(GM.REAP, ()=>this._ripe);
        act(GM.SOW, ()=>!this._s);
        act(GM.WATER, ()=>!!this._s && !this._ripe && !this._wet);
        act(GM.FERT, ()=>!!this._s && !this._ripe && !this._s.fert);

        this.addRt('farm', {get: ()=>this._s && {...this._s, ripe:this._ripe, wet:this._wet}});
        root.sow = this._sow.bind(this);
        root.water = this._water.bind(this);
        root.fert = this._fert.bind(this);
        root.reap = this._reap.bind(this);
        root.farmStatus = this._status.bind(this);
        root.farmGrow = this._grow.bind(this);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.SOW, this._onSow.bind(this));
        root.on(GM.WATER, this._water.bind(this));
        root.on(GM.FERT, this._fert.bind(this));
        root.on(GM.REAP, this._reap.bind(this));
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
