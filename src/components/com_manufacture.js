import Com from './com.js'
import {GM} from '../core/setting.js'
import DB from '../data/db.js'
import TimeSystem from '../systems/time.js'
import Story from '../systems/story.js'
import {outOf} from '../data/recipecheck.js'
import {stationState, advanceManufacture, beginManufacture, FUEL_SLOT, OUTPUT_SLOT} from '../systems/manufacture.js'
const _tag = 'manu';


//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : manu
// 功能 : 工作站(docs/crafting.md)：act craft＝通知 scene 開製作面板，配方看 recipe.json 的 at＝工作站名(usage.json 的 station)
//  工作站以遊戲時間推進生產，未載入地圖時由上次結算的分鐘補算進度
//--------------------------------------------------
export class COM_Manu extends Com
{
    get tag() {return _tag;}
    get station() {return DB.usage(this.root.usage)?.station ?? this.root.usage;}
    get fuels() {return DB.usage(this.root.usage)?.fuel ?? DB.usage(this.station)?.fuel ?? null;}

    _now() {return TimeSystem.toTotalMinutes(TimeSystem.time);}

    _state()
    {
        this._work ??= stationState(this._now());
        advanceManufacture(this._work, this._now(), this.fuels);
        this._fire();
        return this._work;
    }

    // 有燃料的工作站：火＝訂單在燒 或 有人在用(NPC 的 use/unuse)
    _fire()
    {
        if(!this.fuels || !this._work) {return;}
        const w = this._work;
        this.root.setLook?.((w.job && w.burn > 0) || this._using ? 'on' : 'off');
    }

    _bindUse(root)
    {
        const ops = root.ops, op = root.op;
        const USE = {use:true, unuse:false};
        root.ops = ()=>{
            const list = (ops?.() ?? []).filter(id=>!(id in USE));
            return [...list, this._using ? 'unuse' : 'use'];
        };
        root.op = (id)=>{
            if(!(id in USE)) {return op?.(id);}
            this._using = USE[id];
            this._state();
            return true;
        };
    }

    _canStart(rid, taker)
    {
        const state = this._state(), r = DB.recipe(rid);
        if(!r || state.job || state.materials.some(Boolean)) {return 0;}
        if(state.output && state.output.id !== outOf(r).id) {return 0;}
        if(!taker.recipesAt(this.station).some(([id])=>id === rid)) {return 0;}
        if(Object.keys(r.in).length > FUEL_SLOT) {return 0;}
        return taker.craftable(rid);
    }

    _start(rid, n, taker)
    {
        const max = this._canStart(rid, taker);
        if(!Number.isInteger(n) || n < 1 || n > max) {return false;}
        const state = this._state(), r = DB.recipe(rid);
        state.materials = Object.entries(r.in).map(([id, count])=>({id, count:count*n}));
        for(const item of state.materials) {taker.consumeItem(item);}
        state.job = {rid, total:n, done:0, left:0, time:r.time, in:{...r.in}, out:outOf(r)};
        beginManufacture(state, this.fuels);
        this._fire();
        Story.onItem();
        return true;
    }

    _slot(state, i)
    {
        if(i === FUEL_SLOT) {return state.fuel;}
        if(i === OUTPUT_SLOT) {return state.output;}
        return state.materials[i];
    }

    _clear(state, i)
    {
        if(i === FUEL_SLOT) {state.fuel = null;}
        else if(i === OUTPUT_SLOT) {state.output = null;}
        else {state.materials[i] = null;}
    }

    _take(i, taker)
    {
        const state = this._state();
        if(i < FUEL_SLOT && state.job) {return 0;}
        const item = this._slot(state, i);
        if(!item?.count) {return 0;}
        const count = item.count - (taker.receive({...item}) ?? item.count);
        item.count -= count;
        if(item.count === 0) {this._clear(state, i);}
        return count;
    }

    // 拖曳：整疊拿出來（生產中材料鎖定）
    _pull(i)
    {
        const state = this._state();
        if(i < FUEL_SLOT && state.job) {return null;}
        const item = this._slot(state, i);
        if(!item?.count) {return null;}
        this._clear(state, i);
        return item;
    }

    _cancel(taker)
    {
        const state = this._state();
        if(!state.job) {return false;}
        state.job = null;
        for(let i=0; i<FUEL_SLOT; i++)
        {
            const item = state.materials[i];
            if(!item?.count) {continue;}
            const remain = taker?.receive?.({...item}) ?? item.count;
            if(remain > 0) {this.ctx.dropItem({...item, count:remain});}
        }
        state.materials = [];
        this._fire();
        return true;
    }

    _canFuel(id) {return !!(this.fuels?.[id] > 0);}

    // 放燃料：同種疊上去（不受 cps 限制）、不同種互換；回傳換出來的那疊（沒有＝null），不能放＝false
    _addFuel(item)
    {
        if(!item?.count || !this._canFuel(item.id)) {return false;}
        const state = this._state();
        let old = null;
        if(state.fuel && state.fuel.id !== item.id) {old = state.fuel; state.fuel = null;}
        state.fuel ??= {id:item.id, count:0};
        state.fuel.count += item.count;
        if(state.job && state.burn <= 0) {beginManufacture(state, this.fuels);}
        this._fire();
        return old;
    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _giveBack(taker)
    {
        const {send, dropItem} = this.ctx;
        for(const it of this._legacy ?? [])
        {
            const remain = taker?.receive?.({...it}) ?? it.count;
            if(remain > 0) {dropItem({...it, count:remain});}
        }
        if(this._legacy?.length) {send('msg', '_craft_return'.lab());}
        this._legacy = null;
    }

    _craft(taker)
    {
        const {send, root} = this.ctx;
        if(!taker?.isPlayer) {return;}
        this._giveBack(taker);
        send('craft', root);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 1.提供 [外部操作的指令]
        root._setAct(GM.CRAFT, ()=>GM.EN);
        root.manufactureState = this._state.bind(this);
        root.manufactureFuels = ()=>this.fuels;
        root.manufactureMax = this._canStart.bind(this);
        root.startManufacture = this._start.bind(this);
        root.cancelManufacture = this._cancel.bind(this);
        root.takeManufacture = this._take.bind(this);
        root.pullManufacture = this._pull.bind(this);
        root.canManufactureFuel = this._canFuel.bind(this);
        root.addManufactureFuel = this._addFuel.bind(this);
        const canPickup = root.canPickup;
        root.canPickup = ()=>{
            const s = this._state();
            return canPickup?.()!==false && !s.job && !s.output && !s.fuel && !s.materials.some(Boolean) && !this._legacy?.length;
        };

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.CRAFT, this._craft.bind(this));

        // 有燃料的工作站自己跟著時間補算、開關火(不靠面板)；場景關掉時 Phaser 直接 destroy，要自己取消
        if(this.fuels)
        {
            this._using = false;
            this._bindUse(root);
            const tick = ()=>{if(root.scene) {this._state();} else {TimeSystem.unregister(tick);}};
            TimeSystem.register(tick);
            root.scene.events.once('shutdown', ()=>TimeSystem.unregister(tick));
        }
    }

    //------------------------------------------------------
    // 提供 載入、儲存的功能，上層會呼叫
    //------------------------------------------------------
    load(data)
    {
        const items = data?.[_tag]?.storage?.items?.filter(it=>it?.id && it.count > 0);
        if(items?.length) {this._legacy = items;}
        if(data?.[_tag]?.work) {this._work = structuredClone(data[_tag].work);}
        if(this.fuels) {this._state();}
    }

    save()
    {
        const work = this._state();
        const data = {};
        if(this._legacy?.length) {data.storage = {items:this._legacy};}
        if(work.job || work.output || work.fuel || work.burn || work.materials.some(Boolean)) {data.work = structuredClone(work);}
        return Object.keys(data).length ? {[_tag]:data} : {};
    }
}
