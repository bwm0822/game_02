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
        return this._work;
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
        Story.onItem();
        return true;
    }

    _slot(state, i)
    {
        if(i === FUEL_SLOT) {return state.fuel;}
        if(i === OUTPUT_SLOT) {return state.output;}
        return state.materials[i];
    }

    _take(i, taker, index)
    {
        const state = this._state();
        if(i < FUEL_SLOT && state.job) {return 0;}
        const item = this._slot(state, i);
        if(!item?.count) {return 0;}
        let count = item.count;
        if(index !== undefined)
        {
            if(!Number.isInteger(index) || index < 0 || (taker.storage.capacity !== -1 && index >= taker.storage.capacity)) {return 0;}
            const dest = taker.storage.items[index];
            if(dest?.id && dest.id !== item.id) {return 0;}
            count = Math.min(count, (DB.item(item.id).cps ?? 1) - (dest?.count ?? 0));
            if(count <= 0) {return 0;}
            taker.receive({...item, count:count + (dest?.count ?? 0)}, index);
        }
        else {count -= taker.receive({...item}) ?? count;}

        item.count -= count;
        if(item.count === 0)
        {
            if(i === FUEL_SLOT) {state.fuel = null;}
            else if(i === OUTPUT_SLOT) {state.output = null;}
            else {state.materials[i] = null;}
        }
        return count;
    }

    _takeAll(taker)
    {
        let count = this._take(OUTPUT_SLOT, taker);
        for(let i=0; i<FUEL_SLOT; i++) {count += this._take(i, taker);}
        return count;
    }

    _cancel(taker)
    {
        const state = this._state();
        if(!state.job) {return false;}
        state.job = null;
        for(let i=0; i<FUEL_SLOT; i++) {this._take(i, taker);}
        return true;
    }

    _canFuel(id)
    {
        const state = this._state();
        return !!(this.fuels?.[id] > 0 && (!state.fuel || state.fuel.id === id));
    }

    _addFuel(item)
    {
        if(!item?.count || !this._canFuel(item.id)) {return false;}
        const state = this._state();
        state.fuel ??= {id:item.id, count:0};
        state.fuel.count += item.count;
        if(state.job && state.burn <= 0) {beginManufacture(state, this.fuels);}
        return true;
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
        root.takeAllManufacture = this._takeAll.bind(this);
        root.canManufactureFuel = this._canFuel.bind(this);
        root.addManufactureFuel = this._addFuel.bind(this);
        const canPickup = root.canPickup;
        root.canPickup = ()=>{
            const s = this._state();
            return canPickup?.()!==false && !s.job && !s.output && !s.fuel && !s.materials.some(Boolean) && !this._legacy?.length;
        };

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.CRAFT, this._craft.bind(this));
    }

    //------------------------------------------------------
    // 提供 載入、儲存的功能，上層會呼叫
    //------------------------------------------------------
    load(data)
    {
        const items = data?.[_tag]?.storage?.items?.filter(it=>it?.id && it.count > 0);
        if(items?.length) {this._legacy = items;}
        if(data?.[_tag]?.work) {this._work = structuredClone(data[_tag].work);}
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
