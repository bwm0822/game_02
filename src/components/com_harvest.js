import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import Pickup from '../items/pickup.js'
import AudioManager from '../manager/audio.js'
import Local from '../infra/local.js'
const _tag = 'harvest';

//--------------------------------------------------
// 類別 : 元件(component)
// 功能 : 可採集的 prefab 物件(class harvest／chop，docs/prefab.md「植物」)，採完進入耗盡狀態，定時重生
//  外觀＝prefab 的 look：full(長滿)／empty(採完)；採集進度自己存，look 不存(root.saveLook=false)
//  參數寫在 prefab(caps.js 的 CAPS[].pf)：
//    harvest：yield {id,count}＝每摘一次得到、times＝能摘幾次(預設 1)、respawn＝幾分鐘長回來(預設 60)
//    chop   ：tool＝要的工具 cat_sub、hits＝砍幾下(預設 1)、drop {id,count}＝倒下掉在地上、respawn；倒下後 occlude none
//--------------------------------------------------
function _lab(id) {return DB.item(id)?.lab || id;}

export class COM_Harvest extends Com
{
    get tag() {return _tag;}
    get act() {return GM.HARVEST;}
    get _max() {return this._p.times ?? 1;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _setHarvested(on)
    {
        const {root} = this.ctx;
        this._harvested = on;
        if(on)
        {
            this._respawnAt ??= TimeSystem.timeAfter(this._p.respawn ?? 60);
            root._delAct(this.act);
            root.setZone(false, this.tag);
        }
        else
        {
            this._respawnAt = null;
            this._cur = this._max;
            root._setAct(this.act, () => GM.EN);
            root.setZone(true, this.tag);
        }
        root.setLook(on ? 'empty' : 'full');
    }

    async _take(taker)
    {
        const {send} = this.ctx;
        const y = this._p.yield;
        AudioManager.harvest();
        if(y)
        {
            taker.receive?.({id:y.id, count:y.count ?? 1});
            send('msg', '_harvest_get'.lab({item:_lab(y.id)}));
        }
        return --this._cur <= 0;
    }

    async _onAct(taker)
    {
        if(!await this._take(taker)) {return;}
        this._setHarvested(true);
        this.ctx.root.save();
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        const {bb} = this.ctx;
        this._p = DB.prefab(bb.prefab) ?? {};
        this._harvested = false;
        this._respawnAt = null;
        this._cur = this._max;

        root.saveLook = false;
        root._setAct(this.act, () => GM.EN);
        this.addRt('harvest', {get: () => this._harvested});
        root.on(this.act, this._onAct.bind(this));
        root.setLook('full');
    }

    load(data)
    {
        const d = data?.[_tag];
        if(!d) {return;}

        if(d.cur !== undefined) {this._cur = d.cur;}
        if(!d.harvested) {return;}

        const now = TimeSystem.toTotalMinutes(TimeSystem.time);
        if(now >= TimeSystem.toTotalMinutes(d.respawnAt)) {return;}

        this._respawnAt = d.respawnAt;
        this._setHarvested(true);
    }

    save()
    {
        if(this._harvested)
        {
            const now = TimeSystem.toTotalMinutes(TimeSystem.time);
            if(now >= TimeSystem.toTotalMinutes(this._respawnAt)) {return {};}
            return {[_tag]:{harvested: true, respawnAt: this._respawnAt}};
        }
        return this._cur < this._max ? {[_tag]:{cur: this._cur}} : {};
    }
}

export class COM_Chop extends COM_Harvest
{
    get act() {return GM.CHOP;}
    get _max() {return this._p.hits ?? 1;}

    async _take(taker)
    {
        const {scene, root, send, ept} = this.ctx;
        const p = this._p;
        let putDown = null;
        if(p.tool)
        {
            const hasTool = (e) => DB.item(e.id)?.cat_sub?.includes(p.tool);
            if(!taker.findEquip?.(hasTool))
            {
                const tool = taker.findItem?.(hasTool);
                if(!tool)
                {
                    send('msg', '_harvest_need_tool'.lab({tool:Local.name(p.tool)}));
                    return false;
                }
                putDown = taker.hold?.(tool.id);
            }
        }
        this._cur--;
        AudioManager.chop();
        await taker.anim_melee?.(root);
        putDown?.();
        if(this._cur > 0)
        {
            send('msg', '_harvest_chop'.lab({cur:this._max - this._cur, max:this._max}));
            return false;
        }
        if(p.drop)
        {
            const {id, count = 1} = p.drop;
            const pos = root.pos;
            const at = ept(pos, {th:GM.W.EMPTY, random:true, includeP:false});
            new Pickup(scene, pos.x, pos.y - 32).init_runtime({id, count}).falling(at);
            send('msg', '_harvest_drop'.lab({item:_lab(id), count}));
        }
        return true;
    }

    // 倒下＝不遮擋(樹樁)；ItemView 已經照 prefab／class 算好原本的
    bind(root)
    {
        super.bind(root);
        const base = root.occludeType;
        Object.defineProperty(root, 'occludeType', {get: () => this._harvested ? GM.OCCLUDE.NONE : base, configurable: true});
    }
}
