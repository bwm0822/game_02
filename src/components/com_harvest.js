import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import AudioManager from '../manager/audio.js'
import Local from '../infra/local.js'
const _tag = 'harvest';
const REAP_ANIM = 'reap';

//--------------------------------------------------
// 類別 : 元件(component)
// 功能 : 可採集的 prefab 物件(usage harvest／chop／mine，docs/prefab.md「植物」)，採完進入耗盡狀態，定時重生
//  外觀＝prefab 的 look：full(長滿)／empty(採完)；採集進度自己存，look 不存(root.saveLook=false)
//  參數寫在 prefab(caps.js 的 CAPS[].pf)：
//    harvest：空手拔(anim.json 的 reap，同種田的收成)，yield {id,count}＝每摘一次得到、times＝能摘幾次(預設 1)、respawn＝幾分鐘長回來(預設 60)
//    chop   ：tool＝要的工具 cat_sub、hits＝砍幾下(預設 1)、drop {id,count}＝倒下掉在地上、respawn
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

    // 摘一次：進 taker 包包(滿了掉地上)，摘完 times 次＝採完
    _pick(taker)
    {
        const {root, send, dropItem} = this.ctx;
        if(!root.scene || this._harvested) {return false;}
        const y = this._p.yield;
        if(y)
        {
            const count = y.count ?? 1;
            const remain = taker.receive?.({id:y.id, count}) ?? count;
            if(remain > 0) {dropItem?.({id:y.id, count:remain});}
            send('msg', '_harvest_get'.lab({item:_lab(y.id)}));
        }
        if(--this._cur <= 0) {this._finish();}
        return true;
    }

    _finish()
    {
        this._setHarvested(true);
        this.ctx.root.save();
    }

    async _onAct(taker)
    {
        const pick = ()=>this._pick(taker);
        return taker.anim_use ? taker.anim_use(this.ctx.root, null, REAP_ANIM, pick) : pick();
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
    get _hitMsg() {return '_harvest_chop';}

    async _onAct(taker) {if(await this._take(taker)) {this._finish();}}

    async _take(taker)
    {
        const {root, send, dropItem} = this.ctx;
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
        await taker.anim_melee?.(root, () => AudioManager.chop());
        putDown?.();
        if(this._cur > 0)
        {
            send('msg', this._hitMsg.lab({cur:this._max - this._cur, max:this._max}));
            return false;
        }
        if(p.drop)
        {
            const {id, count = 1} = p.drop;
            dropItem({id, count});
            send('msg', '_harvest_drop'.lab({item:_lab(id), count}));
        }
        return true;
    }
}

// 挖礦(usage mine，docs/mining.md)：同砍樹，敲 hits 下碎掉、drop 掉在地上；碎掉＝整個物件移除(不佔格)，
// 走 GameObject._remove() 的 removed＋respawnAt，重生時間到了下次進地圖再長回來
export class COM_Mine extends COM_Chop
{
    get act() {return GM.MINE;}
    get _hitMsg() {return '_harvest_mine';}

    async _onAct(taker)
    {
        if(!await this._take(taker)) {return;}
        const {root} = this.ctx;
        root.bb.respawn = this._p.respawn ?? 60;
        root._remove();
    }
}
