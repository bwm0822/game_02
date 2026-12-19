import Com from './com.js'
import DB from '../data/db.js'
import AudioManager from '../manager/audio.js'
import Pools from '../manager/pools.js'
import {keyOf} from '../data/pooldata.js'
import {GM} from '../core/setting.js'
const _tag = 'pool';
const TOOL = 'shovel';
const STOCK_ANIM = 'stock';
const PLANK = 'plank';      // 蓋一格橋用一片，拆掉還回來
const DECK_W = 1;           // 橋面自己的 weight(加上地面 1＝2)：走得過去，又不會被當成空地(開墾、放東西、道具掉上去)
const NEAR = 8;             // 點湖心：只試最近的幾個岸邊(大湖全試會卡)
const DECK_DEPTH = 0.6;     // 水面(0)、魚影(0.5)上面，角色下面
const DECOR_DEPTH = 0.55;   // 水上的裝飾：魚影上面、橋面下面

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : pool
// 功能 : 一格水(usage pool，docs/fishing.md「挖水池」「湖泊／河流」)：釣魚、放魚、填平；相鄰的水格合成一池，魚、繁殖在 manager/pools.js
//  Tiled 畫的水(bb.wild，bb.lake＝哪個湖)：整池都不能放魚，照湖的設定才能填平；跟它接在一起的挖的格子隨時能填
//  蓋橋：這格還是水(同一池、算 1 條魚的位置、魚從底下游過去)，多一片橋面、人走得過去；蓋著橋只能拆橋、觀察，要先拆才能填
//  Tiled 畫的橋(tileset 屬性 bridge)：一樣是蓋著橋的水格，橋面用圖塊的圖，不能拆、不存檔
//  Tiled 疊在水上的其他圖塊＝純裝飾(setDecor)：只是畫在水面上，不影響任何動作跟通行，填平時一起不見、不存檔
//  存檔：每格存游在這格裡的魚＋這池的繁殖倒數 {pool:{fish:[id], at:{id:總分鐘}, bridge?}}，讀檔時同一池的再合起來
//--------------------------------------------------
const _lab = (id)=>DB.item(id)?.lab || id;

export class COM_Pool extends Com
{
    get tag() {return _tag;}
    get _pool() {return this._mgr.at(this._key);}
    get wild() {return !!this.ctx.bb.wild;}
    get lake() {return this.ctx.bb.lake;}
    get _fillable() {return !this.wild || !!this._mgr.lakes[this.lake]?.bury;}

    // pools.js 照岸邊形狀換圖
    setImg(key, frame, pipe) {this.ctx.root.partsWhere?.(()=>true)[0]?.list[0]?.setTexture(key, frame).setPipeline(pipe);}

    get bridged() {return !!this._bridge;}
    get fixed() {return !!this._fixed;}

    // 把 Tiled 的圖塊畫成圖片：tiles＝[{key, frame, flipX, flipY, rotation}]，由下往上；比格子大的圖塊同 Tiled 對齊格子左下角
    _tileImgs(tiles, depth)
    {
        const {scene} = this.ctx, {x, y} = this._center, {tileWidth:tw, tileHeight:th} = scene.map.map;
        return tiles.map(d=>{
            const img = scene.add.image(x, y, d.key, d.frame).setFlip(d.flipX, d.flipY).setRotation(d.rotation).setDepth(depth).setPipeline('Light2D');
            return img.setPosition(x + (img.width - tw)/2, y - (img.height - th)/2);
        });
    }

    _setDecor(tiles) {this._decor = this._tileImgs(tiles, DECOR_DEPTH);}

    // Tiled 畫的橋
    _fixBridge(decks)
    {
        this._fixed = this._tileImgs(decks, DECK_DEPTH);
        this._setBridge(true);
    }

    // pools.js 照四周接法換橋面的圖
    setDeck(key, frame)
    {
        const {scene} = this.ctx, {x, y} = this._center;
        this._deck ??= scene.add.image(x, y, key, frame).setDepth(DECK_DEPTH).setPipeline('Light2D');
        this._deck.setTexture(key, frame);
    }

    _setBridge(on)
    {
        const {root, scene} = this.ctx;
        if(this.bridged === on) {return;}
        this._bridge = on;
        root.removeWeight();
        this._water ??= {weight:root.view.weight};
        root.view.weight = on ? DECK_W : this._water.weight;
        root.addWeight();
        scene.map.setWater(...this._tile, !on);
        scene.events.emit('waterway');
        if(!on) {this._deck?.destroy(); this._deck = null;}
        this._mgr.drawBridges();
    }

    _hasPlank(taker) {return (taker.queryItem?.(itm=>itm.id===PLANK).length ?? 0) > 0;}

    async _build(taker)
    {
        const {root, send} = this.ctx;
        if(this.bridged || !this._shore || this._boat) {return false;}
        if(!this._hasPlank(taker)) {send('msg', '_bridge_need'.lab({item:_lab(PLANK)})); return false;}
        await taker.anim_melee?.(root, ()=>AudioManager.chop());
        if(!root.scene || this.bridged || this._boat || !this._hasPlank(taker)) {return false;}
        taker.consumeItem({id:PLANK, count:1});
        this._setBridge(true);
        send('msg', '_bridge_done'.lab());
        send(GM.EVT.REFRESH);
        return true;
    }

    // 橋上有角色或地上的道具
    _occupied()
    {
        const {scene} = this.ctx, [tx, ty] = this._tile;
        return scene.roles.some(r=>(r.tiles?.() ?? []).some(([x, y])=>x===tx && y===ty)) || scene.map.hasDrop(tx, ty);
    }

    async _unbuild(taker)
    {
        const {root, send, dropItem} = this.ctx;
        if(!this.bridged || this.fixed) {return false;}
        const busy = ()=>this._occupied() && (send('msg', '_bridge_busy'.lab()), true);
        if(busy()) {return false;}
        await taker.anim_melee?.(root, ()=>AudioManager.chop());
        if(!root.scene || !this.bridged || busy()) {return false;}     // 拆的時候有人走上來
        this._setBridge(false);
        const remain = taker.receive?.({id:PLANK, count:1}) ?? 1;
        if(remain) {dropItem({id:PLANK, count:remain});}
        send('msg', '_unbridge_done'.lab());
        send(GM.EVT.REFRESH);
        return true;
    }

    // 靠岸的格子站它旁邊；四面都是水的站整池的岸邊
    _getPts(mover)
    {
        const {root, scene} = this.ctx, map = scene.map;
        const eps = (go)=>map.getApproachEps(go.footprint(), mover?.bb.tile);
        if(this._shore || mover?.sailing) {return eps(root);}
        const near = mover?.carrier ? eps(root) : [];       // 在甲板上：旁邊那格水站得到就好
        if(near.length) {return near;}
        const c = this._center, from = mover?.pos ?? c;
        const far = (p)=>Math.hypot(p.x - from.x, p.y - from.y) + Math.hypot(p.x - c.x, p.y - c.y);
        return (this._pool?.cells ?? []).flatMap(eps).map(p=>({p, d:far(p)})).sort((a, b)=>a.d - b.d).slice(0, NEAR).map(e=>e.p);
    }

    get _boat() {return this.ctx.scene.map.waterTaken(...this._tile);}      // 上面停著船(含玩家坐的)：不能蓋橋、填平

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
        if(this._pool.wild || !DB.item(id)?.fish || n() <= 0) {return false;}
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
        if(this.bridged || !this._fillable || this._pool.water.busy || !this._shore || this._boat) {return false;}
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
        if(!root.scene || this._boat) {return false;}
        send('msg', '_bury_done'.lab());
        if(this.wild) {this._mgr.gone.add(this._key);}
        root._remove();
        return true;
    }

    // 觀察顯示的狀態(一行一筆)
    _status()
    {
        const p = this._pool;
        if(p.wild) {return [];}
        const due = p.due(), n = p.counts();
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
        if(this.wild)
        {
            Object.defineProperty(root, 'label', {get:()=>'water_lab'.lab(), configurable:true});
            Object.defineProperty(root, 'des', {get:()=>'water_des'.lab(), configurable:true});
        }
        this._mgr.add(this._key, this);
        scene.map.setWater(x0, y0, true);
        Object.defineProperty(root, 'walkOver', {get:()=>this.bridged || !!GM.player?.sailing || (!!GM.player?.carrier && !!scene.map.deckAt(x0, y0)), configurable:true});   // 左鍵點橋、甲板＝走上去，坐著船點水面＝划過去(GameScene)

        const water = (ok)=>()=>this.bridged ? GM.HIDE : ok() ? GM.EN : GM.DIS;
        root._setAct(GM.FISH, water(()=>true));
        root._setAct(GM.STOCK, ()=>this.bridged || this._pool?.wild ? GM.HIDE : this._pool?.room > 0 ? GM.EN : GM.DIS);
        root._setAct(GM.BRIDGE, water(()=>this._shore && !this._boat));
        root._setAct(GM.UNBRIDGE, ()=>this.bridged && !this.fixed ? GM.EN : GM.HIDE);
        root._setAct(GM.BURY, ()=>this._fillable ? water(()=>this._shore && !this._boat)() : GM.HIDE);

        root.getPts = this._getPts.bind(this);
        root.actHere = (act, taker)=>act===GM.FISH && !!this._pool?.near(...scene.map.worldToTile(taker.pos.x, taker.pos.y));
        root.inWater = (pt)=>!!this._pool?.water.inWater(pt);
        root.sow = this._stock.bind(this);       // 選一包的模式(UI.MODE.SOW)點了包包裡的魚
        root.bury = this._bury.bind(this);
        root.bridge = this._build.bind(this);
        root.unbridge = this._unbuild.bind(this);
        root.fixBridge = this._fixBridge.bind(this);
        root.setDecor = this._setDecor.bind(this);
        root.poolStatus = this._status.bind(this);
        this.addRt('bridged', {get:()=>this.bridged});
        this.addRt('pool', {get:()=>this._pool});
        this.addRt('fishShadows', {get:()=>this._pool?.water.list() ?? []});

        root.on(GM.FISH, this._fish.bind(this));
        root.on(GM.STOCK, ()=>this.ctx.send('sow', root, 'fish'));
        root.on(GM.BURY, this._bury.bind(this));
        root.on(GM.BRIDGE, this._build.bind(this));
        root.on(GM.UNBRIDGE, this._unbuild.bind(this));
    }

    unbind()
    {
        this._deck?.destroy();
        this._fixed?.forEach(i=>i.destroy());
        this._decor?.forEach(i=>i.destroy());
        this._mgr.remove(this._key);
        this.ctx.scene.map.setWater(...this._tile, false);
    }

    load(data)
    {
        const d = data?.[_tag];
        if(!d) {return;}
        this._mgr.load(this._key, d);
        if(d.bridge) {this._setBridge(true);}
    }

    save()
    {
        const p = this._pool;
        return p ? {[_tag]:{fish:p.fishIn(this._key), at:{...p.at}, ...(this.bridged && {bridge:true})}} : {};
    }
}
