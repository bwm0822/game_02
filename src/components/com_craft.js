import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import Local from '../infra/local.js'
import {evalCond} from '../systems/script.js'
import {outOf, placesOf, HAND} from '../data/recipecheck.js'
const _tag = 'craft';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : craft
// 功能 : 玩家照 recipe.json 做東西(docs/crafting.md)：材料從包包扣、走持續動作(root.busy)，每做好一個扣一次材料
//  station＝工作站名(usage.json 的 station)，null＝隨手做(hand)；只看得到 at 有這個地點的配方
//  中斷：已做好的留著，正在做的那個不扣材料
//--------------------------------------------------
const _lab = (id)=>DB.item(id)?.lab || id;

export class COM_Craft extends Com
{
    get tag() {return _tag;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _count(id)
    {
        return this.root.queryItem?.(itm=>itm.id===id).reduce((s,itm)=>s+itm.count, 0) ?? 0;
    }

    _hasTool(cat)
    {
        const {root} = this.ctx;
        const ok = (e)=>DB.item(e.id)?.cat_sub?.includes(cat);
        return !!(root.findEquip?.(ok) || root.findItem?.(ok));
    }

    _usable(r, station)
    {
        return r && placesOf(r).includes(station ?? HAND) && evalCond(r.if);
    }

    // 看得到的配方 [[id, recipe]]，照 recipe.json 的順序
    _recipesAt(station=null)
    {
        return Object.entries(DB.recipes()).filter(([, r])=>this._usable(r, station));
    }

    // 材料／工具夠做幾個(不看工作站)
    _craftable(rid)
    {
        const r = DB.recipe(rid);
        if(!r) {return 0;}
        if(r.tool && !this._hasTool(r.tool)) {return 0;}
        return Math.min(...Object.entries(r.in ?? {}).map(([id, n])=>Math.floor(this._count(id) / n)));
    }

    _consume(r)
    {
        const {root} = this.ctx;
        for(const [id, n] of Object.entries(r.in)) {root.consumeItem?.({id, count:n});}
    }

    _give(r)
    {
        const {root, send, dropItem} = this.ctx;
        const o = outOf(r);
        const remain = root.receive?.({id:o.id, count:o.n}) ?? o.n;
        if(remain > 0) {dropItem?.({id:o.id, count:remain});}
        send('msg', '_craft_get'.lab({item:_lab(o.id), count:o.n}));
    }

    // 做 n 個；材料不夠就做到夠的為止。開始了回傳 true
    _craft(rid, n=1, station=null)
    {
        const {root, send} = this.ctx;
        const r = DB.recipe(rid);
        if(!this._usable(r, station)) {return false;}
        if(r.tool && !this._hasTool(r.tool)) {send('msg', '_craft_no_tool'.lab({tool:Local.name(r.tool)})); return false;}
        n = Math.min(Math.max(1, Math.floor(n)), this._craftable(rid));
        if(n <= 0) {send('msg', '_craft_lack'.lab()); return false;}

        const job = this._job = {rid, total:n, done:0, left:r.time, time:r.time};
        root.pop?.('st-craft', {duration:-1});
        root.busy?.({
            speed: GM.CRAFT_SPEED,
            step: ()=>{
                if(--job.left > 0) {return 'go';}
                if(this._craftable(rid) <= 0) {return 'done';}
                this._consume(r);
                this._give(r);
                job.left = r.time;
                return ++job.done >= n ? 'done' : 'go';
            },
            click: ()=>false,
            stop: (why)=>{
                root.pop?.();
                if(this._job === job) {this._job = null;}
                if(why !== 'done') {send('msg', '_craft_stop'.lab({count:job.done}));}
                send('refresh');
            },
        });
        return true;
    }

    _cancel()
    {
        if(this._job) {this.root.stopBusy?.('cancel');}
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.recipesAt = this._recipesAt.bind(this);
        root.craftable = this._craftable.bind(this);
        root.craft = this._craft.bind(this);
        root.craftJob = ()=>this._job ?? null;
        root.cancelCraft = this._cancel.bind(this);
    }
}
