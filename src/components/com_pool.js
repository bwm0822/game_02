import Com from './com.js'
import DB from '../data/db.js'
import AudioManager from '../manager/audio.js'
import Pools from '../manager/pools.js'
import {keyOf} from '../data/pooldata.js'
import {GM} from '../core/setting.js'
const _tag = 'pool';
const TOOL = 'shovel';
const STOCK_ANIM = 'stock';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : pool
// 功能 : 挖的水池的一格(usage pool，docs/fishing.md「挖水池」)：釣魚、放魚、填平；相鄰的水格合成一池，魚、繁殖在 manager/pools.js
//  存檔：每格存游在這格裡的魚＋這池的繁殖倒數 {pool:{fish:[id], at:{id:總分鐘}}}，讀檔時同一池的再合起來
//--------------------------------------------------
const _lab = (id)=>DB.item(id)?.lab || id;

export class COM_Pool extends Com
{
    get tag() {return _tag;}
    get _pool() {return this._mgr.at(this._key);}

    // pools.js 照岸邊形狀換圖
    setImg(key, frame) {this.ctx.root.partsWhere?.(()=>true)[0]?.list[0]?.setTexture(key, frame);}

    // 靠岸的格子站它旁邊；四面都是水的站整池的岸邊
    _getPts(mover)
    {
        const {root, scene} = this.ctx, map = scene.map;
        const eps = (go)=>map.getApproachEps(go.footprint(), mover?.bb.tile);
        return this._shore ? eps(root) : (this._pool?.cells ?? []).flatMap(eps);
    }

    get _shore() {return this.ctx.scene.map.hasSide(...this._tile, {around:true});}

    _fish(taker)
    {
        const pool = this._pool;
        if(!pool.count) {this.ctx.send('msg', '_pool_no_fish'.lab()); return;}
        pool.water.start(taker);
    }

    // 放魚：拿著魚往水裡放，扣 taker 1 條
    async _stock(taker, id)
    {
        const {root, send} = this.ctx;
        const n = ()=>taker.queryItem?.(itm=>itm.id===id).reduce((s, itm)=>s+itm.count, 0) ?? 0;
        if(!DB.item(id)?.fish || n() <= 0) {return false;}
        if(this._pool.room <= 0) {send('msg', '_pool_full'.lab()); return false;}
        const apply = ()=>{
            if(!root.scene || n() <= 0 || !this._pool.stock(id, this._center)) {return false;}
            taker.consumeItem({id, count:1});
            send('msg', '_pool_stock'.lab({item:_lab(id)}));
            send(GM.EVT.REFRESH);
            return true;
        };
        return taker.anim_use ? taker.anim_use(root, id, STOCK_ANIM, apply) : apply();
    }

    // 填平這一格：裝不下的魚會消失，先問
    async _bury(taker)
    {
        const {root, send} = this.ctx;
        if(this._pool.water.busy || !this._shore) {return false;}
        const putDown = taker.takeTool?.(TOOL, '_bury_need_tool');
        if(!putDown) {return false;}
        const lost = this._pool.count - (this._pool.cap - 1);
        if(lost > 0)
        {
            const ok = await new Promise(res=>send('confirm', '_bury_confirm'.lab({count:lost}), res));
            if(!ok) {putDown(); return false;}
        }
        await taker.anim_melee?.(root, ()=>AudioManager.chop());
        putDown();
        if(!root.scene) {return false;}
        send('msg', '_bury_done'.lab());
        root._remove();
        return true;
    }

    // 觀察顯示的狀態(一行一筆)
    _status()
    {
        const p = this._pool, due = p.due(), n = p.counts();
        const out = ['pool_count'.lab({cur:p.count, max:p.cap})];
        for(const id of Object.keys(n))
        {
            const m = due[id];
            out.push(m===undefined ? 'pool_fish'.lab({item:_lab(id), count:n[id]})
                   : m > 1440 ? 'pool_due_d'.lab({item:_lab(id), count:n[id], d:Math.ceil(m/1440)})
                   : 'pool_due_h'.lab({item:_lab(id), count:n[id], h:Math.ceil(m/60)}));
        }
        if(p.room <= 0) {out.push('pool_full'.lab());}
        else if(!Object.values(n).some(v=>v >= 2)) {out.push('pool_pair'.lab());}
        return out;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        const {scene} = this.ctx;
        root.setDepth(0);       // 水面是地面：不蓋住站在旁邊的角色
        root.saveLook = false;
        Object.defineProperty(root, 'isFixture', {value:false});     // 躲在樹後面不用挖洞
        const {x0, y0} = root.footprint();
        this._tile = [x0, y0];
        this._center = scene.map.tileToWorld(x0, y0);
        this._key = keyOf(x0, y0);
        this._mgr = Pools.of(scene);
        this._mgr.add(this._key, this);

        root._setAct(GM.FISH, ()=>GM.EN);
        root._setAct(GM.STOCK, ()=>this._pool?.room > 0 ? GM.EN : GM.DIS);
        root._setAct(GM.BURY, ()=>this._shore ? GM.EN : GM.DIS);

        root.getPts = this._getPts.bind(this);
        root.inWater = (pt)=>!!this._pool?.water.inWater(pt);
        root.sow = this._stock.bind(this);       // 選一包的模式(UI.MODE.SOW)點了包包裡的魚
        root.bury = this._bury.bind(this);
        root.poolStatus = this._status.bind(this);
        this.addRt('pool', {get:()=>this._pool});
        this.addRt('fishShadows', {get:()=>this._pool?.water.list() ?? []});

        root.on(GM.FISH, this._fish.bind(this));
        root.on(GM.STOCK, ()=>this.ctx.send('sow', root, 'fish'));
        root.on(GM.BURY, this._bury.bind(this));
    }

    unbind() {this._mgr.remove(this._key);}

    load(data) {if(data?.[_tag]) {this._mgr.load(this._key, data[_tag]);}}

    save()
    {
        const p = this._pool;
        return p ? {[_tag]:{fish:p.fishIn(this._key), at:{...p.at}}} : {};
    }
}
